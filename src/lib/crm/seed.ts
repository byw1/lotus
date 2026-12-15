import type { Db, Statement } from "@/lib/db";

import {
  seedAnswers,
  seedBooths,
  seedContacts,
  seedGrants,
  seedOrganizations,
  seedSponsorships,
  seedTasks,
} from "./seed-data";

export type SeedReport = Record<
  "organizations" | "contacts" | "sponsorships" | "booths" | "grants" | "tasks" | "answers",
  number
>;

/**
 * Load `seed-data.ts`. Idempotent: anything already present (matched by name,
 * title, or organization + year + type) is left exactly as it is, so running
 * it again after the board has edited records changes nothing.
 *
 * Runs as two batches (organizations, then everything that points at them)
 * plus a few reads, because D1 on the free plan allows 50 queries per request
 * and a batch counts as one. That is what lets the live site load this data
 * from a button in /admin.
 */
export async function runSeed(db: Db): Promise<SeedReport> {
  const before = await counts(db);

  const orgs: Statement[] = [];
  for (const org of seedOrganizations) {
    orgs.push({
      text: `INSERT INTO organizations (name, kind, tags, website, email, address, notes, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (lower(name)) DO NOTHING`,
      params: [
        org.name,
        org.kind,
        org.tags,
        org.website ?? null,
        org.email ?? null,
        org.address ?? null,
        org.notes ?? null,
        org.source,
      ],
    });
  }

  await db.batch(orgs);

  const ids = new Map(
    (await db.query<{ id: number; name: string }>("SELECT id, name FROM organizations")).map(
      (row) => [row.name.toLowerCase(), row.id],
    ),
  );
  const orgId = (name: string) => {
    const id = ids.get(name.toLowerCase());
    if (!id) throw new Error(`Seed data refers to an organization that is not in it: ${name}`);
    return id;
  };

  const rest: Statement[] = [];

  for (const contact of seedContacts) {
    rest.push({
      text: `INSERT INTO contacts (name, organization_id, title, notes, source)
       SELECT $1, $2, $3, $4, $5
       WHERE NOT EXISTS (SELECT 1 FROM contacts WHERE lower(name) = lower($1) AND organization_id = $2)`,
      params: [
        contact.name,
        orgId(contact.organization),
        contact.title,
        contact.notes ?? null,
        contact.source,
      ],
    });
  }

  for (const s of seedSponsorships) {
    rest.push({
      text: `INSERT INTO sponsorships (organization_id, festival_year, level, stage, amount_cents, in_kind_cents,
         in_kind_description, commission_report, next_step, notes, source)
       SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11
       WHERE NOT EXISTS (SELECT 1 FROM sponsorships WHERE organization_id = $1 AND festival_year = $2)`,
      params: [
        orgId(s.organization),
        s.festival_year,
        s.level,
        s.stage,
        s.amount_cents ?? null,
        s.in_kind_cents ?? null,
        s.in_kind_description ?? null,
        s.commission_report ?? null,
        s.next_step ?? null,
        s.notes ?? null,
        s.source,
      ],
    });
  }

  for (const booth of seedBooths) {
    rest.push({
      text: `INSERT INTO booths (organization_id, festival_year, booth_type, status, source)
       SELECT $1, $2, $3, $4, $5
       WHERE NOT EXISTS (SELECT 1 FROM booths WHERE organization_id = $1 AND festival_year = $2 AND booth_type = $3)`,
      params: [
        orgId(booth.organization),
        booth.festival_year,
        booth.booth_type,
        booth.status,
        booth.source,
      ],
    });
  }

  for (const g of seedGrants) {
    rest.push({
      text: `INSERT INTO grants (name, funder_id, kind, status, festival_year, amount_cents, deadline, timing_note,
         match_required, eligibility, url, next_step, notes, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (lower(name)) DO NOTHING`,
      params: [
        g.name,
        g.funder ? orgId(g.funder) : null,
        g.kind,
        g.status,
        g.festival_year ?? null,
        g.amount_cents ?? null,
        g.deadline ?? null,
        g.timing_note ?? null,
        g.match_required ?? null,
        g.eligibility ?? null,
        g.url ?? null,
        g.next_step ?? null,
        g.notes ?? null,
        g.source,
      ],
    });
  }

  for (const task of seedTasks) {
    rest.push({
      text: `INSERT INTO tasks (title, area, due_on, organization_id, notes)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (lower(title)) DO NOTHING`,
      params: [
        task.title,
        task.area,
        task.due_on ?? null,
        task.organization ? orgId(task.organization) : null,
        task.notes ?? null,
      ],
    });
  }

  for (const answer of seedAnswers) {
    rest.push({
      text: `INSERT INTO answers (title, category, body, notes, source)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (lower(title)) DO NOTHING`,
      params: [answer.title, answer.category, answer.body, answer.notes ?? null, answer.source],
    });
  }

  await db.batch(rest);

  const after = await counts(db);
  return Object.fromEntries(
    TABLES.map((table) => [table, (after[table] ?? 0) - (before[table] ?? 0)]),
  ) as SeedReport;
}

const TABLES = [
  "organizations",
  "contacts",
  "sponsorships",
  "booths",
  "grants",
  "tasks",
  "answers",
] as const;

async function counts(db: Db): Promise<Record<string, number>> {
  // Scalar subqueries, not a UNION: D1 caps the terms in a compound SELECT.
  const [row] = await db.query(
    `SELECT ${TABLES.map((table) => `(SELECT count(*) FROM ${table}) AS ${table}`).join(", ")}`,
  );
  return Object.fromEntries(Object.entries(row ?? {}).map(([key, value]) => [key, Number(value)]));
}
