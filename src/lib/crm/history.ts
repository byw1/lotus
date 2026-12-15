import { type Db, type Row } from "@/lib/db";

import { entities, getEntity, type EntityDef } from "./entities";

/**
 * Change history with undo.
 *
 * Every create, edit, stage move and delete made through `repo.ts` writes a
 * row to `changes` with the record as it was before and after. Undo puts it
 * back: a create is deleted, an edit restores the old values, a delete puts
 * the row back under its old id, along with anything that was deleted or
 * unlinked with it.
 */

export type ChangeAction = "create" | "update" | "delete";

export type Change = {
  id: number;
  table_name: string;
  record_id: number;
  action: ChangeAction;
  label: string | null;
  before: string | null;
  after: string | null;
  author: string | null;
  undone_at: string | null;
  batch: string | null;
  created_at: string;
};

/** What went with an organization when it was deleted. */
type Cascade = {
  deleted: Record<string, Row[]>;
  unlinked: { table: string; column: string; ids: number[] }[];
};

const CASCADE_DELETE = ["sponsorships", "booths", "activities"] as const;
const CASCADE_UNLINK = [
  { table: "contacts", column: "organization_id" },
  { table: "grants", column: "funder_id" },
  { table: "tasks", column: "organization_id" },
  { table: "submissions", column: "organization_id" },
  { table: "performers", column: "organization_id" },
  { table: "dragon_teams", column: "organization_id" },
  { table: "budget_lines", column: "organization_id" },
] as const;

function label(entity: EntityDef, row: Row | null): string | null {
  if (!row) return null;
  const value = row[entity.titleField];
  return value === null || value === undefined ? null : String(value).slice(0, 200);
}

export async function recordChange(
  db: Db,
  entity: EntityDef,
  recordId: number,
  action: ChangeAction,
  before: unknown,
  after: unknown,
  author: string | null | undefined,
  title: string | null,
): Promise<void> {
  await db.query(
    `INSERT INTO changes (table_name, record_id, action, label, before, after, author)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      entity.table,
      recordId,
      action,
      title,
      before === undefined || before === null ? null : JSON.stringify(before),
      after === undefined || after === null ? null : JSON.stringify(after),
      author ?? null,
    ],
  );
}

export const changeLabel = label;

/** Only the columns that actually changed, before and after. */
export function diff(before: Row, after: Row): { before: Row; after: Row } | null {
  const was: Row = {};
  const now: Row = {};
  for (const key of Object.keys(after)) {
    if (key === "updated_at" || key === "created_at") continue;
    if (String(before[key] ?? "") !== String(after[key] ?? "")) {
      was[key] = before[key] ?? null;
      now[key] = after[key] ?? null;
    }
  }
  return Object.keys(now).length ? { before: was, after: now } : null;
}

/** Everything an organization delete will take with it, read before the delete. */
export async function cascadeSnapshot(db: Db, entity: EntityDef, id: number): Promise<Cascade> {
  const cascade: Cascade = { deleted: {}, unlinked: [] };
  // A booth's paperwork checklist goes with it. Object key order puts it after
  // the booths, so undo inserts the booths first.
  const requirementsOf = async (boothIds: unknown[]) =>
    boothIds.length
      ? db.query(
          `SELECT * FROM booth_requirements WHERE booth_id IN (${boothIds.map((_, index) => `$${index + 1}`).join(", ")})`,
          boothIds,
        )
      : [];
  if (entity.key === "booths") {
    const requirements = await requirementsOf([id]);
    if (requirements.length) cascade.deleted.booth_requirements = requirements;
    return cascade;
  }
  // A sponsorship takes its benefits checklist with it. Undo re-inserts
  // `deleted` in key order, so the benefits go in after their sponsorships.
  if (entity.key === "sponsorships") {
    cascade.deleted.sponsor_benefits = await db.query(
      "SELECT * FROM sponsor_benefits WHERE sponsorship_id = $1",
      [id],
    );
    return cascade;
  }
  if (entity.key === "grants") {
    cascade.deleted.grant_packet_items = await db.query(
      "SELECT * FROM grant_packet_items WHERE grant_id = $1",
      [id],
    );
    return cascade;
  }
  if (entity.key !== "organizations") return cascade;
  for (const table of CASCADE_DELETE) {
    cascade.deleted[table] = await db.query(`SELECT * FROM ${table} WHERE organization_id = $1`, [
      id,
    ]);
  }
  const requirements = await requirementsOf((cascade.deleted.booths ?? []).map((row) => row.id));
  if (requirements.length) cascade.deleted.booth_requirements = requirements;
  cascade.deleted.sponsor_benefits = await db.query(
    `SELECT b.* FROM sponsor_benefits b JOIN sponsorships s ON s.id = b.sponsorship_id
     WHERE s.organization_id = $1`,
    [id],
  );
  for (const { table, column } of CASCADE_UNLINK) {
    const rows = await db.query<{ id: number }>(`SELECT id FROM ${table} WHERE ${column} = $1`, [
      id,
    ]);
    if (rows.length) cascade.unlinked.push({ table, column, ids: rows.map((row) => row.id) });
  }
  return cascade;
}

export async function listChanges(
  db: Db,
  options: { table?: string; recordId?: number; limit?: number } = {},
): Promise<Change[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (options.table) {
    params.push(options.table);
    where.push(`table_name = $${params.length}`);
  }
  if (options.recordId) {
    params.push(options.recordId);
    where.push(`record_id = $${params.length}`);
  }
  params.push(Math.min(options.limit ?? 100, 500));
  return db.query<Change>(
    `SELECT * FROM changes ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY id DESC LIMIT $${params.length}`,
    params,
  );
}

export function entityForTable(table: string): EntityDef | null {
  return Object.values(entities).find((entity) => entity.table === table) ?? getEntity(table);
}

function insertRow(table: string, row: Row): { text: string; params: unknown[] } {
  const columns = Object.keys(row);
  return {
    text: `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")})`,
    params: columns.map((column) => row[column]),
  };
}

export type UndoResult =
  { ok: true; message: string; href: string } | { ok: false; message: string };

/** Reverse one change. Only the latest change to a record can be undone, so undo never skips over a later edit. */
export async function undoChange(db: Db, changeId: number): Promise<UndoResult> {
  const [change] = await db.query<Change>("SELECT * FROM changes WHERE id = $1", [changeId]);
  if (!change) return { ok: false, message: "That change no longer exists." };
  if (change.undone_at) return { ok: false, message: "That change was already undone." };
  const entity = entityForTable(change.table_name);
  if (!entity) return { ok: false, message: "That kind of record no longer exists." };

  const [latest] = await db.query<{ id: number }>(
    "SELECT id FROM changes WHERE table_name = $1 AND record_id = $2 AND undone_at IS NULL ORDER BY id DESC LIMIT 1",
    [change.table_name, change.record_id],
  );
  if (latest && latest.id !== change.id) {
    return {
      ok: false,
      message: "This record was changed again afterwards. Undo the later change first.",
    };
  }

  const table = entity.table;
  const id = change.record_id;
  const href = `/admin/${entity.key}/${id}`;
  const statements: { text: string; params?: unknown[] }[] = [];

  if (change.action === "create") {
    statements.push({ text: `DELETE FROM ${table} WHERE id = $1`, params: [id] });
  } else if (change.action === "update") {
    const before = JSON.parse(change.before ?? "{}") as Row;
    const columns = Object.keys(before).filter((column) => /^[a-z_]+$/.test(column));
    if (!columns.length) return { ok: false, message: "Nothing to undo." };
    const [exists] = await db.query(`SELECT id FROM ${table} WHERE id = $1`, [id]);
    if (!exists) return { ok: false, message: "That record has since been deleted." };
    statements.push({
      text: `UPDATE ${table} SET ${columns.map((column, index) => `${column} = $${index + 1}`).join(", ")} WHERE id = $${columns.length + 1}`,
      params: [...columns.map((column) => before[column]), id],
    });
  } else {
    const before = JSON.parse(change.before ?? "null") as {
      row: Row;
      cascade?: Cascade;
      /** Set when the record was merged into another: what moved over. */
      moved?: { table: string; column: string; ids: number[] }[];
      mergedInto?: number;
    } | null;
    if (!before?.row) return { ok: false, message: "Nothing to restore." };
    statements.push(insertRow(table, before.row));
    for (const [child, rows] of Object.entries(before.cascade?.deleted ?? {})) {
      for (const row of rows) statements.push(insertRow(child, row));
    }
    for (const { table: child, column, ids } of before.cascade?.unlinked ?? []) {
      if (!ids.length) continue;
      statements.push({
        text: `UPDATE ${child} SET ${column} = $1 WHERE id IN (${ids.map((_, index) => `$${index + 2}`).join(", ")}) AND ${column} IS NULL`,
        params: [id, ...ids],
      });
    }
    for (const { table: child, column, ids } of before.moved ?? []) {
      if (!ids.length || !before.mergedInto) continue;
      statements.push({
        text: `UPDATE ${child} SET ${column} = $1 WHERE ${column} = $2 AND id IN (${ids.map((_, index) => `$${index + 3}`).join(", ")})`,
        params: [id, before.mergedInto, ...ids],
      });
    }
  }

  statements.push({
    text: "UPDATE changes SET undone_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = $1",
    params: [change.id],
  });

  try {
    await db.batch(statements);
  } catch (error) {
    console.error("[history] undo failed", error);
    return {
      ok: false,
      message:
        change.action === "delete"
          ? "It could not be restored, probably because something with the same name now exists."
          : "That could not be undone.",
    };
  }

  const what = entity.singular.toLowerCase();
  return change.action === "create"
    ? { ok: true, message: `Removed the ${what} that was added.`, href: `/admin/${entity.key}` }
    : change.action === "update"
      ? { ok: true, message: `Put the ${what} back the way it was.`, href }
      : { ok: true, message: `Restored the deleted ${what}.`, href };
}

/** Undo a whole CSV import: remove every record it added that nobody has changed since. */
export async function undoBatch(db: Db, batch: string): Promise<UndoResult> {
  const changes = await db.query<Change>(
    "SELECT * FROM changes WHERE batch = $1 AND undone_at IS NULL ORDER BY id",
    [batch],
  );
  const entity = changes[0] ? entityForTable(changes[0].table_name) : null;
  if (!entity) return { ok: false, message: "That import was already undone." };
  const touched = await db.query<{ record_id: number }>(
    `SELECT DISTINCT record_id FROM changes WHERE table_name = $1 AND batch IS NOT $2
       AND record_id IN (SELECT record_id FROM changes WHERE batch = $2)`,
    [entity.table, batch],
  );
  const keep = new Set(touched.map((row) => row.record_id));
  const removable = changes.filter((change) => !keep.has(change.record_id));
  const statements = removable.flatMap((change) => [
    { text: `DELETE FROM ${entity.table} WHERE id = $1`, params: [change.record_id] },
    {
      text: "UPDATE changes SET undone_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = $1",
      params: [change.id],
    },
  ]);
  for (let start = 0; start < statements.length; start += 200) {
    await db.batch(statements.slice(start, start + 200));
  }
  const kept = changes.length - removable.length;
  return {
    ok: true,
    message: `Removed ${removable.length} imported ${entity.plural.toLowerCase()}${kept ? `; kept ${kept} that were edited since` : ""}.`,
    href: `/admin/${entity.key}`,
  };
}
