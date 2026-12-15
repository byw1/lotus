import type { Db, Row, Statement } from "@/lib/db";

import { entities } from "./entities";

/**
 * Year rollover: everyone who sponsored last year becomes a renewal prospect
 * for next year, at the same level, with last year's amount in the notes.
 * One click, logged as one batch so it can be undone together.
 */

/** Stages that mean an organization actually sponsored that year. */
export const SPONSORED = ["committed", "approved", "paid", "past"];

export type RolloverPlan = { from: number; to: number; rows: Row[]; skipped: number };

export async function planRollover(db: Db, from: number): Promise<RolloverPlan> {
  const to = from + 1;
  const rows = await db.query(
    `SELECT s.*, o.name AS organization_name FROM sponsorships s
       JOIN organizations o ON o.id = s.organization_id
      WHERE s.festival_year = $1 AND s.stage IN (${SPONSORED.map((_, index) => `$${index + 2}`).join(", ")})
      ORDER BY lower(o.name)`,
    [from, ...SPONSORED],
  );
  const already = new Set(
    (
      await db.query<{ organization_id: number }>(
        "SELECT organization_id FROM sponsorships WHERE festival_year = $1",
        [to],
      )
    ).map((row) => Number(row.organization_id)),
  );
  const fresh = rows.filter((row) => !already.has(Number(row.organization_id)));
  return { from, to, rows: fresh, skipped: rows.length - fresh.length };
}

export async function runRollover(
  db: Db,
  plan: RolloverPlan,
  author: string,
): Promise<{ added: number; batch: string }> {
  const batch = `rollover-${plan.to}-${Date.now().toString(36)}`;
  const statements: Statement[] = [];
  for (const row of plan.rows) {
    const amount =
      typeof row.amount_cents === "number" && row.amount_cents > 0
        ? ` Gave $${(row.amount_cents / 100).toLocaleString("en-US")} in ${plan.from}.`
        : "";
    const values = {
      organization_id: row.organization_id,
      festival_year: plan.to,
      level: row.level,
      stage: "prospect",
      owner: row.owner ?? null,
      next_step: "Ask about renewing",
      notes: `Renewal: sponsored in ${plan.from} (${String(row.level ?? "")}).${amount}`,
    };
    const columns = Object.keys(values);
    statements.push({
      text: `INSERT INTO ${entities.sponsorships.table} (${columns.join(", ")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")})`,
      params: Object.values(values),
    });
    statements.push({
      text: `INSERT INTO changes (table_name, record_id, action, label, after, author, batch)
             VALUES ('sponsorships', last_insert_rowid(), 'create', $1, $2, $3, $4)`,
      params: [String(row.organization_name ?? ""), JSON.stringify(values), author, batch],
    });
  }
  for (let start = 0; start < statements.length; start += 200) {
    await db.batch(statements.slice(start, start + 200));
  }
  return { added: plan.rows.length, batch };
}
