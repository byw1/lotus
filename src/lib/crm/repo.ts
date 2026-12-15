import { NOW, type Db, type Row } from "@/lib/db";

import { COMMITTED_STAGES, entities, optionLabel, type EntityDef, type FieldDef } from "./entities";
import { cascadeSnapshot, changeLabel, diff, recordChange } from "./history";
import { formatMoney, toCsv } from "./values";

/**
 * Reads and writes for the operations backend.
 *
 * Every function takes the `Db` explicitly, so the tests can hand in an
 * in-memory SQLite and the scripts can hand in whatever they opened.
 */

export type ListOptions = {
  q?: string;
  filters?: Record<string, string>;
  limit?: number;
};

/** Column names come only from entity definitions; this is the last check. */
function ident(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Refusing identifier ${name}`);
  return `"${name}"`;
}

function editable(entity: EntityDef): FieldDef[] {
  return entity.fields.filter((field) => !field.readOnly);
}

export async function listRecords(
  db: Db,
  entity: EntityDef,
  options: ListOptions = {},
): Promise<Row[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  const orgColumn = entity.fields.find((field) => field.type === "organization")?.name;

  const q = options.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    const columns = entity.search.map(
      (column) =>
        `COALESCE(CAST(t.${ident(column)} AS text), '') LIKE $${params.length} ESCAPE '\\'`,
    );
    // Records that hang off an organization are also found by its name.
    if (orgColumn) {
      columns.push(`COALESCE(org.name, '') LIKE $${params.length} ESCAPE '\\'`);
    }
    where.push(`(${columns.join(" OR ")})`);
  }

  for (const [name, value] of Object.entries(options.filters ?? {})) {
    const field = entity.fields.find((candidate) => candidate.name === name && candidate.filter);
    if (!field || !value) continue;
    if (field.type === "year" && !/^\d{4}$/.test(value)) continue;
    if (field.type === "select" && !field.options?.some((option) => option.value === value))
      continue;
    params.push(field.type === "year" ? Number(value) : value);
    where.push(`t.${ident(name)} = $${params.length}`);
  }

  const join = orgColumn
    ? `LEFT JOIN organizations org ON org.id = t.${ident(orgColumn)}`
    : "LEFT JOIN (SELECT NULL AS name) org ON 1 = 1";
  const select = orgColumn ? "t.*, org.name AS organization_name" : "t.*";

  params.push(Math.min(options.limit ?? 500, 2000));
  return db.query(
    `SELECT ${select} FROM ${ident(entity.table)} t ${join}
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY ${entity.orderBy} LIMIT $${params.length}`,
    params,
  );
}

export async function getRecord(db: Db, entity: EntityDef, id: number): Promise<Row | null> {
  const rows = await db.query(`SELECT * FROM ${ident(entity.table)} WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function createRecord(
  db: Db,
  entity: EntityDef,
  values: Record<string, unknown>,
  author?: string | null,
): Promise<number> {
  // A blank value is left out rather than sent as NULL, so the column's own
  // default applies (an activity logged with no date is dated today).
  const columns = editable(entity)
    .map((field) => field.name)
    .filter((name) => values[name] !== null && values[name] !== undefined);
  const rows = await db.query<{ id: number }>(
    `INSERT INTO ${ident(entity.table)} (${columns.map(ident).join(", ")})
     VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")}) RETURNING id`,
    columns.map((name) => values[name]),
  );
  const id = rows[0].id;
  const after = await getRecord(db, entity, id);
  await recordChange(db, entity, id, "create", null, after, author, changeLabel(entity, after));
  return id;
}

export async function updateRecord(
  db: Db,
  entity: EntityDef,
  id: number,
  values: Record<string, unknown>,
  author?: string | null,
): Promise<void> {
  const columns = editable(entity)
    .map((field) => field.name)
    .filter((name) => name in values);
  if (!columns.length) return;
  const before = await getRecord(db, entity, id);
  await db.query(
    `UPDATE ${ident(entity.table)} SET ${columns.map((name, index) => `${ident(name)} = $${index + 1}`).join(", ")},
     updated_at = ${NOW} WHERE id = $${columns.length + 1}`,
    [...columns.map((name) => values[name]), id],
  );
  await logUpdate(db, entity, id, before, author);
}

async function logUpdate(
  db: Db,
  entity: EntityDef,
  id: number,
  before: Row | null,
  author?: string | null,
): Promise<void> {
  const after = await getRecord(db, entity, id);
  if (!before || !after) return;
  const changed = diff(before, after);
  if (changed) {
    await recordChange(
      db,
      entity,
      id,
      "update",
      changed.before,
      changed.after,
      author,
      changeLabel(entity, after),
    );
  }
}

export async function deleteRecord(
  db: Db,
  entity: EntityDef,
  id: number,
  author?: string | null,
): Promise<void> {
  const row = await getRecord(db, entity, id);
  if (!row) return;
  const cascade = await cascadeSnapshot(db, entity, id);
  await db.query(`DELETE FROM ${ident(entity.table)} WHERE id = $1`, [id]);
  await recordChange(
    db,
    entity,
    id,
    "delete",
    { row, cascade },
    null,
    author,
    changeLabel(entity, row),
  );
}

export async function organizationOptions(db: Db): Promise<{ id: number; name: string }[]> {
  return db.query<{ id: number; name: string }>(
    "SELECT id, name FROM organizations ORDER BY lower(name)",
  );
}

/** Everything that hangs off one organization, for its detail page. */
export async function organizationRelations(db: Db, id: number) {
  const [contacts, sponsorships, booths, grants, activities, tasks] = await Promise.all([
    db.query("SELECT * FROM contacts WHERE organization_id = $1 ORDER BY name", [id]),
    db.query("SELECT * FROM sponsorships WHERE organization_id = $1 ORDER BY festival_year DESC", [
      id,
    ]),
    db.query("SELECT * FROM booths WHERE organization_id = $1 ORDER BY festival_year DESC", [id]),
    db.query("SELECT * FROM grants WHERE funder_id = $1 ORDER BY deadline NULLS LAST", [id]),
    db.query(
      "SELECT * FROM activities WHERE organization_id = $1 ORDER BY occurred_on DESC, id DESC",
      [id],
    ),
    db.query(
      "SELECT * FROM tasks WHERE organization_id = $1 ORDER BY (status = 'done'), due_on NULLS LAST",
      [id],
    ),
  ]);
  return { contacts, sponsorships, booths, grants, activities, tasks };
}

/** A field's value as human text, for tables and CSV. */
export function displayValue(field: FieldDef, row: Row): string {
  const value = row[field.name];
  switch (field.type) {
    case "organization":
      return String(row.organization_name ?? (value ? `#${value}` : ""));
    case "select":
      return optionLabel(field, value);
    case "money":
      return formatMoney(value);
    case "bool":
      return value ? "Yes" : "";
    default:
      return value === null || value === undefined ? "" : String(value);
  }
}

export async function exportCsv(
  db: Db,
  entity: EntityDef,
  options: ListOptions = {},
): Promise<string> {
  const rows = await listRecords(db, entity, { ...options, limit: 2000 });
  const fields = entity.fields;
  return toCsv(
    ["id", ...fields.map((field) => field.label), "Created", "Updated"],
    rows.map((row) => [
      row.id,
      ...fields.map((field) => displayValue(field, row)),
      row.created_at,
      row.updated_at,
    ]),
  );
}

export type Dashboard = {
  year: number;
  counts: Record<string, number>;
  pipeline: { stage: string; count: number; cash: number; inKind: number }[];
  committedCash: number;
  committedInKind: number;
  booths: { status: string; count: number }[];
  deadlines: Row[];
  tasks: Row[];
  followUps: Row[];
  newSubmissions: number;
};

export async function dashboard(db: Db, year: number, today: string): Promise<Dashboard> {
  // One row of scalar subqueries rather than a UNION: D1 caps the number of
  // terms in a compound SELECT well below the number of tables.
  const [countRow] = await db.query(
    `SELECT ${Object.values(entities)
      .map((entity) => `(SELECT count(*) FROM ${ident(entity.table)}) AS ${ident(entity.key)}`)
      .join(", ")}`,
  );
  const counts = Object.fromEntries(
    Object.entries(countRow ?? {}).map(([key, value]) => [key, Number(value)]),
  );

  const [pipeline, booths, deadlines, tasks, followUps, submissions] = await Promise.all([
    db.query<{ stage: string; count: number; cash: number; in_kind: number }>(
      `SELECT stage, count(*) AS count, COALESCE(sum(amount_cents), 0) AS cash,
              COALESCE(sum(in_kind_cents), 0) AS in_kind
       FROM sponsorships WHERE festival_year = $1 GROUP BY stage`,
      [year],
    ),
    db.query<{ status: string; count: number }>(
      "SELECT status, count(*) AS count FROM booths WHERE festival_year = $1 GROUP BY status",
      [year],
    ),
    db.query(
      `SELECT g.*, org.name AS organization_name FROM grants g LEFT JOIN organizations org ON org.id = g.funder_id
       WHERE g.status NOT IN ('awarded', 'declined', 'missed', 'not-eligible', 'submitted')
         AND (g.deadline >= $1 OR (g.deadline IS NULL AND g.timing_note IS NOT NULL))
       ORDER BY g.deadline NULLS LAST, g.name LIMIT 12`,
      [today],
    ),
    db.query(
      `SELECT t.*, org.name AS organization_name FROM tasks t LEFT JOIN organizations org ON org.id = t.organization_id
       WHERE t.status <> 'done' ORDER BY t.due_on NULLS LAST, t.id LIMIT 12`,
    ),
    db.query(
      `SELECT s.*, org.name AS organization_name FROM sponsorships s JOIN organizations org ON org.id = s.organization_id
       WHERE s.next_step_due IS NOT NULL AND s.stage NOT IN ('paid', 'declined', 'past')
       ORDER BY s.next_step_due LIMIT 10`,
    ),
    db.query<{ count: number }>("SELECT count(*) AS count FROM submissions WHERE status = 'new'"),
  ]);

  const committed = pipeline.filter((row) => COMMITTED_STAGES.includes(row.stage));
  return {
    year,
    counts,
    pipeline: pipeline.map((row) => ({
      stage: row.stage,
      count: Number(row.count),
      cash: Number(row.cash),
      inKind: Number(row.in_kind),
    })),
    committedCash: committed.reduce((sum, row) => sum + Number(row.cash), 0),
    committedInKind: committed.reduce((sum, row) => sum + Number(row.in_kind), 0),
    booths: booths.map((row) => ({ status: row.status, count: Number(row.count) })),
    deadlines,
    tasks,
    followUps,
    newSubmissions: Number(submissions[0]?.count ?? 0),
  };
}

/** Set an entity's board field (stage or status), validated against its options. */
export async function setBoardValue(
  db: Db,
  entity: EntityDef,
  id: number,
  value: string,
  author?: string | null,
): Promise<boolean> {
  const field = entity.fields.find((candidate) => candidate.name === entity.boardField);
  if (!field || !field.options?.some((option) => option.value === value)) return false;
  const before = await getRecord(db, entity, id);
  await db.query(
    `UPDATE ${ident(entity.table)} SET ${ident(field.name)} = $1, updated_at = ${NOW} WHERE id = $2`,
    [value, id],
  );
  await logUpdate(db, entity, id, before, author);
  return true;
}

export type SearchHit = { entity: EntityDef; id: number; title: string; detail: string };

/** One search box over everything: organizations, contacts, grants, tasks and answers. */
export async function searchEverything(db: Db, q: string): Promise<SearchHit[]> {
  const term = q.trim();
  if (term.length < 2) return [];
  const keys = ["organizations", "contacts", "grants", "tasks", "answers", "submissions"] as const;
  const results = await Promise.all(
    keys.map(async (key) => {
      const entity = entities[key];
      const rows = await listRecords(db, entity, { q: term, limit: 15 });
      const detailField = entity.fields.find(
        (field) => field.list && field.name !== entity.titleField,
      );
      return rows.map((row) => ({
        entity,
        id: Number(row.id),
        title: String(row[entity.titleField] ?? ""),
        detail: detailField ? displayValue(detailField, row) : "",
      }));
    }),
  );
  return results.flat();
}

/** Addresses for a mail merge or a BCC line, skipping anyone marked do-not-contact. */
export function emailList(rows: Row[]): string[] {
  const seen = new Set<string>();
  for (const row of rows) {
    const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
    if (email && !row.do_not_contact) seen.add(email);
  }
  return [...seen];
}
