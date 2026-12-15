import type { Db, Row, Statement } from "@/lib/db";

import { entities, type EntityDef } from "./entities";
import { changeLabel, recordChange } from "./history";

/**
 * Find and merge likely duplicates: organizations with the same name once
 * "Inc.", "The", punctuation and the like are stripped, or the same website or
 * email; contacts with the same email.
 */

/** Tables that point at an organization, and the column that does. */
export const ORGANIZATION_LINKS = [
  { table: "contacts", column: "organization_id" },
  { table: "sponsorships", column: "organization_id" },
  { table: "booths", column: "organization_id" },
  { table: "grants", column: "funder_id" },
  { table: "tasks", column: "organization_id" },
  { table: "activities", column: "organization_id" },
  { table: "submissions", column: "organization_id" },
  { table: "performers", column: "organization_id" },
  { table: "dragon_teams", column: "organization_id" },
  { table: "budget_lines", column: "organization_id" },
] as const;

const NOISE =
  /\b(the|inc|incorporated|llc|ltd|co|corp|corporation|company|foundation|fdn|of|and|la|los angeles)\b/g;

export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(NOISE, " ")
    .replace(/\s+/g, "")
    .trim();
}

export function domainKey(url: unknown): string {
  if (typeof url !== "string" || !url) return "";
  try {
    return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export type DuplicatePair = { entity: EntityDef; a: Row; b: Row; reason: string };

export async function findDuplicates(db: Db): Promise<DuplicatePair[]> {
  const pairs: DuplicatePair[] = [];
  const seen = new Set<string>();
  const add = (entity: EntityDef, a: Row, b: Row, reason: string) => {
    const [first, second] = Number(a.id) < Number(b.id) ? [a, b] : [b, a];
    const key = `${entity.key}:${first.id}:${second.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    pairs.push({ entity, a: first, b: second, reason });
  };

  const orgs = await db.query("SELECT * FROM organizations ORDER BY id");
  const by = (keyOf: (row: Row) => string, reason: string, entity: EntityDef, rows: Row[]) => {
    const groups = new Map<string, Row[]>();
    for (const row of rows) {
      const key = keyOf(row);
      if (!key) continue;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    for (const group of groups.values()) {
      for (let i = 1; i < group.length; i++) add(entity, group[0], group[i], reason);
    }
  };
  by((row) => nameKey(String(row.name ?? "")), "Same name", entities.organizations, orgs);
  by((row) => domainKey(row.website), "Same website", entities.organizations, orgs);
  by((row) => String(row.email ?? "").toLowerCase(), "Same email", entities.organizations, orgs);

  const contacts = await db.query("SELECT * FROM contacts ORDER BY id");
  by((row) => String(row.email ?? "").toLowerCase(), "Same email", entities.contacts, contacts);
  return pairs;
}

/**
 * Merge `dropId` into `keepId`: blank fields on the kept record are filled
 * from the other, everything linked to the other moves over, and the other is
 * deleted. Both steps go to the change history, so either can be undone.
 */
export async function mergeRecords(
  db: Db,
  entity: EntityDef,
  keepId: number,
  dropId: number,
  author: string,
): Promise<boolean> {
  if (keepId === dropId) return false;
  if (entity.key !== "organizations" && entity.key !== "contacts") return false;
  const [keep] = await db.query(`SELECT * FROM ${entity.table} WHERE id = $1`, [keepId]);
  const [drop] = await db.query(`SELECT * FROM ${entity.table} WHERE id = $1`, [dropId]);
  if (!keep || !drop) return false;

  const fill: Row = {};
  for (const field of entity.fields) {
    if (field.readOnly) continue;
    const mine = keep[field.name];
    const theirs = drop[field.name];
    if ((mine === null || mine === undefined || mine === "") && theirs) {
      fill[field.name] = theirs;
    } else if (field.name === "notes" && theirs && mine !== theirs) {
      fill.notes = `${String(mine)}\n\n(Merged from ${String(drop[entity.titleField])}) ${String(theirs)}`;
    } else if (field.name === "tags" && theirs) {
      const tags = new Set(
        `${String(mine ?? "")},${String(theirs)}`
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      );
      const joined = [...tags].join(", ");
      if (joined !== mine) fill.tags = joined;
    }
  }

  const moved: { table: string; column: string; ids: number[] }[] = [];
  const statements: Statement[] = [];
  if (entity.key === "organizations") {
    for (const { table, column } of ORGANIZATION_LINKS) {
      const rows = await db.query<{ id: number }>(`SELECT id FROM ${table} WHERE ${column} = $1`, [
        dropId,
      ]);
      if (!rows.length) continue;
      moved.push({ table, column, ids: rows.map((row) => row.id) });
      statements.push({
        text: `UPDATE ${table} SET ${column} = $1 WHERE ${column} = $2`,
        params: [keepId, dropId],
      });
    }
  }
  // Files attached to the dropped record (lib/documents) follow it. Undo moves
  // them back by id, so the record_type condition is only needed here.
  const documents = await db.query<{ id: number }>(
    "SELECT id FROM documents WHERE record_type = $1 AND record_id = $2",
    [entity.key, dropId],
  );
  if (documents.length) {
    moved.push({ table: "documents", column: "record_id", ids: documents.map((row) => row.id) });
    statements.push({
      text: "UPDATE documents SET record_id = $1 WHERE record_type = $2 AND record_id = $3",
      params: [keepId, entity.key, dropId],
    });
  }
  const columns = Object.keys(fill);
  statements.push({ text: `DELETE FROM ${entity.table} WHERE id = $1`, params: [dropId] });
  if (columns.length) {
    statements.push({
      text: `UPDATE ${entity.table} SET ${columns.map((column, index) => `${column} = $${index + 1}`).join(", ")}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = $${columns.length + 1}`,
      params: [...columns.map((column) => fill[column]), keepId],
    });
  }
  await db.batch(statements);

  await recordChange(
    db,
    entity,
    dropId,
    "delete",
    { row: drop, moved, mergedInto: keepId },
    null,
    author,
    changeLabel(entity, drop),
  );
  if (columns.length) {
    const before = Object.fromEntries(columns.map((column) => [column, keep[column] ?? null]));
    await recordChange(
      db,
      entity,
      keepId,
      "update",
      before,
      fill,
      author,
      changeLabel(entity, keep),
    );
  }
  return true;
}
