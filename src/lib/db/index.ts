import { migrations } from "./migrations";

/**
 * The operations database: SQLite, in one of two places.
 *
 *   - **Cloudflare D1**, through the `DB` binding declared in `wrangler.jsonc`.
 *     This is what runs in production on Workers. `next dev` gets a local D1
 *     too (stored in `.wrangler/state`), because `next.config.ts` starts the
 *     Cloudflare dev platform, so development runs the same engine and SQL.
 *   - **Node's built-in SQLite** (`node:sqlite`), only outside production and
 *     only when there is no binding: the tests use it in memory, and plain
 *     `next start` uses a file in `.data/`.
 *
 * In production with no binding there is deliberately no fallback. A file on
 * a host that throws its disk away on every deploy would look like it worked
 * and then lose the sponsor list. `getDb()` returns null, and the admin pages
 * say the database is not configured.
 *
 * Every query is parameterized. Identifiers (table and column names) only ever
 * come from the entity definitions in `lib/crm/entities.ts`, never from a
 * request. Queries are written with `$1, $2…` placeholders, which this module
 * rewrites to SQLite's numbered `?1, ?2…`.
 */

export type Row = Record<string, unknown>;

export type Statement = { text: string; params?: unknown[] };

export interface Db {
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>;
  /** Run statements atomically: all of them, or none. */
  batch(statements: Statement[]): Promise<void>;
  close(): Promise<void>;
}

/** SQL for "now" as an ISO-8601 UTC string, the format every timestamp uses. */
export const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/** `$1` → `?1`. The SQL in this codebase never contains a literal `$`. */
export function toSqlite(text: string): string {
  return text.replace(/\$(\d+)/g, "?$1");
}

/** SQLite has no booleans and no undefined. */
function bindable(params: unknown[]): unknown[] {
  return params.map((value) =>
    value === undefined ? null : typeof value === "boolean" ? (value ? 1 : 0) : value,
  );
}

/** Split a migration into statements. Migrations hold no `;` inside strings. */
export function splitStatements(sql: string): string[] {
  return sql
    .split(/;\s*(?:\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean);
}

/** The slice of the D1 binding this module uses. */
export interface D1Like {
  prepare(query: string): {
    bind(...values: unknown[]): D1StatementLike;
  } & D1StatementLike;
  batch(statements: D1StatementLike[]): Promise<unknown>;
}
interface D1StatementLike {
  all<T = Row>(): Promise<{ results: T[] }>;
}

export function fromD1(d1: D1Like): Db {
  const prepare = (text: string, params: unknown[] = []) => {
    const statement = d1.prepare(toSqlite(text));
    return params.length ? statement.bind(...bindable(params)) : statement;
  };
  return {
    async query<T extends Row>(text: string, params: unknown[] = []) {
      const { results } = await prepare(text, params).all<T>();
      return results ?? [];
    },
    async batch(statements) {
      if (!statements.length) return;
      await d1.batch(statements.map((statement) => prepare(statement.text, statement.params)));
    },
    close: async () => {},
  };
}

export async function openSqlite(path: string): Promise<Db> {
  const { DatabaseSync } = await import("node:sqlite");
  if (path !== ":memory:") {
    const { mkdir } = await import("node:fs/promises");
    const { dirname } = await import("node:path");
    await mkdir(dirname(path), { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  const run = <T extends Row>(text: string, params: unknown[] = []) =>
    db
      .prepare(toSqlite(text))
      .all(...(bindable(params) as never[]))
      .map((row) => ({ ...row }) as T);
  return {
    async query<T extends Row>(text: string, params: unknown[] = []) {
      return run<T>(text, params);
    },
    async batch(statements) {
      db.exec("BEGIN");
      try {
        for (const statement of statements) run(statement.text, statement.params);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: async () => db.close(),
  };
}

export async function migrate(db: Db): Promise<void> {
  await db.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at text NOT NULL DEFAULT (${NOW}))`,
  );
  const done = new Set(
    (await db.query<{ id: string }>("SELECT id FROM schema_migrations")).map((row) => row.id),
  );
  for (const migration of migrations) {
    if (done.has(migration.id)) continue;
    await db.batch([
      ...splitStatements(migration.sql).map((text) => ({ text })),
      { text: "INSERT INTO schema_migrations (id) VALUES ($1)", params: [migration.id] },
    ]);
  }
}

/** The D1 binding, when running on Workers or under `next dev`. */
async function d1Binding(): Promise<D1Like | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return ((env as { DB?: D1Like }).DB ?? null) as D1Like | null;
  } catch {
    return null; // not on Workers, and the dev platform is not running
  }
}

/** Where the database lives, or null when none is configured. */
export async function databaseTarget(): Promise<
  { kind: "d1"; d1: D1Like } | { kind: "sqlite"; path: string } | null
> {
  const path = process.env.SQLITE_PATH?.trim();
  if (path) return { kind: "sqlite", path };
  const d1 = await d1Binding();
  if (d1) return { kind: "d1", d1 };
  if (process.env.NODE_ENV === "production") return null;
  return { kind: "sqlite", path: ".data/lotus.sqlite" };
}

type Holder = { promise?: Promise<Db | null> };
const holder = ((globalThis as { __lotusDb?: Holder }).__lotusDb ??= {});

/**
 * The shared, migrated connection. Kept on `globalThis` so Next's module
 * re-evaluation in development does not reopen it on every edit. On Workers
 * the D1 binding lives as long as the isolate, so migrations are checked once
 * per isolate, not once per request.
 */
export function getDb(): Promise<Db | null> {
  holder.promise ??= (async () => {
    const target = await databaseTarget();
    if (!target) return null;
    const db = target.kind === "d1" ? fromD1(target.d1) : await openSqlite(target.path);
    await migrate(db);
    return db;
  })().catch((error) => {
    holder.promise = undefined; // let the next request try again
    throw error;
  });
  return holder.promise;
}

/** For tests and scripts: drop the shared connection. */
export async function resetDb(): Promise<void> {
  const current = holder.promise;
  holder.promise = undefined;
  const db = await current?.catch(() => null);
  await db?.close();
}
