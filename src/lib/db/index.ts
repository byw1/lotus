import { migrations } from "./migrations";

/**
 * The operations database.
 *
 * Two backends behind one tiny interface, the same shape as the rate limiter:
 *
 *   - **Postgres**, through `pg`, whenever `DATABASE_URL` is set. This is what
 *     runs in production (Railway's Postgres plugin sets the variable).
 *   - **PGlite**, Postgres compiled to WASM, when it is not — but only outside
 *     production. A fresh clone gets a real Postgres with no install, stored in
 *     `.data/pglite`, and the tests get one in memory.
 *
 * In production with no `DATABASE_URL` there is deliberately no fallback. An
 * embedded database on a host whose disk is thrown away on every deploy would
 * look like it worked and then lose the sponsor list. `getDb()` returns null,
 * and the admin pages say the database is not configured.
 *
 * Every query is parameterized. Identifiers (table and column names) only ever
 * come from the entity definitions in `lib/crm/entities.ts`, never from a
 * request.
 */

export type Row = Record<string, unknown>;

export interface Db {
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

/** Postgres type OIDs we parse ourselves so both backends agree. */
const INT8 = 20;
const DATE = 1082;
const TIMESTAMPTZ = 1184;
const NUMERIC = 1700;

async function connectPostgres(url: string): Promise<Db> {
  const pg = (await import("pg")).default;
  const types = {
    getTypeParser(oid: number, format?: "text" | "binary") {
      if (oid === INT8 || oid === NUMERIC) return (value: string) => Number(value);
      if (oid === DATE) return (value: string) => value;
      if (oid === TIMESTAMPTZ) return (value: string) => new Date(value).toISOString();
      return pg.types.getTypeParser(oid, format);
    },
  };
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    // Railway's internal network is plain TCP; its public proxy and most
    // managed hosts want TLS. `DATABASE_SSL=true` opts in.
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    types: types as never,
  });
  return {
    async query<T extends Row>(text: string, params: unknown[] = []) {
      const result = await pool.query(text, params);
      return result.rows as T[];
    },
    close: () => pool.end(),
  };
}

async function connectPglite(dataDir: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir !== "memory://") {
    const { mkdir } = await import("node:fs/promises");
    await mkdir(dataDir, { recursive: true });
  }
  const db = new PGlite(dataDir, {
    parsers: {
      [INT8]: (value: string) => Number(value),
      [NUMERIC]: (value: string) => Number(value),
      [DATE]: (value: string) => value,
      [TIMESTAMPTZ]: (value: string) => new Date(value).toISOString(),
    },
  });
  return {
    async query<T extends Row>(text: string, params: unknown[] = []) {
      const result = params.length
        ? await db.query<T>(text, params)
        : await db.exec(text).then((r) => ({ rows: (r.at(-1)?.rows ?? []) as T[] }));
      return result.rows;
    },
    close: () => db.close(),
  };
}

async function migrate(db: Db): Promise<void> {
  await db.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const done = new Set(
    (await db.query<{ id: string }>("SELECT id FROM schema_migrations")).map((row) => row.id),
  );
  for (const migration of migrations) {
    if (done.has(migration.id)) continue;
    await db.query("BEGIN");
    try {
      await db.query(migration.sql);
      await db.query("INSERT INTO schema_migrations (id) VALUES ($1)", [migration.id]);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  }
}

/** Where the database lives, or null when none is configured. */
export function databaseTarget():
  { kind: "postgres"; url: string } | { kind: "pglite"; dir: string } | null {
  const url = process.env.DATABASE_URL?.trim();
  if (url) return { kind: "postgres", url };
  if (process.env.NODE_ENV === "production") return null;
  return { kind: "pglite", dir: process.env.PGLITE_DIR?.trim() || ".data/pglite" };
}

type Holder = { promise?: Promise<Db | null> };
const holder = ((globalThis as { __lotusDb?: Holder }).__lotusDb ??= {});

/**
 * The shared, migrated connection. Kept on `globalThis` so Next's module
 * re-evaluation in development does not open a new pool on every edit.
 */
export function getDb(): Promise<Db | null> {
  holder.promise ??= (async () => {
    const target = databaseTarget();
    if (!target) return null;
    const db =
      target.kind === "postgres"
        ? await connectPostgres(target.url)
        : await connectPglite(target.dir);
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
