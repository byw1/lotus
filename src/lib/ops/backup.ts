/**
 * Nightly backup of the operations database to R2.
 *
 * D1 already keeps point-in-time history (Time Travel: 7 days free, 30 paid), which is
 * the first thing to reach for after a bad edit. This is the second line: a
 * plain SQL file in a separate R2 bucket, so the sponsor list survives even if
 * the database itself is deleted. The file restores with
 * `npx wrangler d1 execute <database> --remote --file <backup>.sql` into an
 * empty database. See docs/OPERATIONS.md.
 *
 * Deliberately free of Next.js and of `server-only`: this runs from the
 * Worker's `scheduled` handler (src/lib/ops/scheduled.ts) as well as from an
 * admin action.
 */

import type { Db, Row } from "../db";

/** The slice of an R2 bucket binding this module uses. */
export interface BucketLike {
  put(
    key: string,
    value: string,
    options?: {
      httpMetadata?: { contentType?: string };
      customMetadata?: Record<string, string>;
    },
  ): Promise<unknown>;
  list(options?: { prefix?: string; cursor?: string }): Promise<{
    objects: { key: string; size: number; uploaded: Date }[];
    truncated: boolean;
    cursor?: string;
  }>;
  delete(keys: string | string[]): Promise<void>;
}

export const BACKUP_PREFIX = "d1/";

/** Daily copies kept. Copies taken on the 1st of a month are kept for good. */
export const KEEP_DAILY = 35;

type SchemaRow = { name: string; type: string; sql: string };

/** One SQL literal. Strings are single-quoted with quotes doubled. */
export function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "boolean") return value ? "1" : "0";
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value) || Array.isArray(value)) {
    const bytes =
      value instanceof ArrayBuffer
        ? new Uint8Array(value)
        : ArrayBuffer.isView(value)
          ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
          : Uint8Array.from(value as number[]);
    return `X'${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}'`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

/**
 * The whole database as SQL: the CREATE TABLE statements, the rows, then the
 * indexes. One query for the schema and one per table, well inside D1's
 * per-invocation query limit for a database this size.
 */
export async function dumpDatabase(
  db: Db,
  takenAt: Date = new Date(),
): Promise<{ sql: string; tables: number; rows: number }> {
  const schema = await db.query<SchemaRow>(
    `SELECT name, type, sql FROM sqlite_master
     WHERE sql IS NOT NULL
       AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'
       AND type IN ('table', 'index')
     ORDER BY (type = 'table') DESC, name`,
  );
  const lines = [
    `-- Lotus Festival operations database, taken ${takenAt.toISOString()}`,
    "-- Restore into an EMPTY database:",
    "--   npx wrangler d1 execute <database> --remote --file <this file>",
    "PRAGMA defer_foreign_keys = true;",
  ];
  // Every table first, then the rows, then the indexes: a row can only be
  // inserted once the table its foreign keys point at exists.
  const tableEntries = schema.filter((entry) => entry.type === "table");
  for (const entry of tableEntries) lines.push("", `${entry.sql.trim()};`);
  let rows = 0;
  for (const entry of tableEntries) {
    const records = await db.query<Row>(`SELECT * FROM ${quoteIdent(entry.name)}`);
    if (records.length) lines.push("");
    for (const record of records) {
      const columns = Object.keys(record);
      lines.push(
        `INSERT INTO ${quoteIdent(entry.name)} (${columns.map(quoteIdent).join(", ")}) VALUES (${columns
          .map((column) => sqlLiteral(record[column]))
          .join(", ")});`,
      );
      rows += 1;
    }
  }
  lines.push("");
  for (const entry of schema) if (entry.type === "index") lines.push(`${entry.sql.trim()};`);
  const tables = tableEntries.length;
  return { sql: `${lines.join("\n")}\n`, tables, rows };
}

/** `d1/2026-12-15.sql`: one file per UTC day, so a re-run replaces it. */
export function backupKey(takenAt: Date): string {
  return `${BACKUP_PREFIX}${takenAt.toISOString().slice(0, 10)}.sql`;
}

/** Keys to delete: daily copies older than KEEP_DAILY days, except the 1sts. */
export function keysToPrune(keys: string[], now: Date, keepDaily = KEEP_DAILY): string[] {
  const cutoff = new Date(now.getTime() - keepDaily * 86_400_000).toISOString().slice(0, 10);
  return keys.filter((key) => {
    const match = /^d1\/(\d{4}-\d{2}-(\d{2}))\.sql$/.exec(key);
    if (!match) return false; // not ours; leave it alone
    return match[1] < cutoff && match[2] !== "01";
  });
}

export async function listBackups(bucket: BucketLike) {
  const objects: { key: string; size: number; uploaded: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: BACKUP_PREFIX, cursor });
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return objects.sort((a, b) => b.key.localeCompare(a.key));
}

export type BackupResult = {
  key: string;
  bytes: number;
  tables: number;
  rows: number;
  pruned: string[];
};

export async function backupToBucket(
  db: Db,
  bucket: BucketLike,
  now: Date = new Date(),
): Promise<BackupResult> {
  const dump = await dumpDatabase(db, now);
  const key = backupKey(now);
  await bucket.put(key, dump.sql, {
    httpMetadata: { contentType: "application/sql; charset=utf-8" },
    customMetadata: { tables: String(dump.tables), rows: String(dump.rows) },
  });
  const existing = await listBackups(bucket);
  const pruned = keysToPrune(
    existing.map((object) => object.key),
    now,
  );
  if (pruned.length) await bucket.delete(pruned);
  return {
    key,
    bytes: new TextEncoder().encode(dump.sql).byteLength,
    tables: dump.tables,
    rows: dump.rows,
    pruned,
  };
}
