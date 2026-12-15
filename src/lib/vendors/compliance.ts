import { site } from "@/config/site";
import { NOW, type Db, type Row } from "@/lib/db";
import {
  CHASED_BOOTH_STATUSES,
  DONE_STATUSES,
  REQUIREMENTS,
  isRequirementStatus,
  requirementDef,
  type RequirementDef,
} from "@/lib/crm/entities-vendors";
import { emailList } from "@/lib/crm/repo";

import type { MapBooth } from "./map";

/**
 * Reads and writes for the per-booth compliance checklist and the "missing
 * documents" view. Every function takes the `Db`, like `lib/crm/repo.ts`.
 */

/** How long before the festival every vendor's paperwork is due. */
export const PAPERWORK_DAYS_BEFORE = 30;

/**
 * Make sure every booth has a checklist row for each requirement its type
 * needs. Cheap and idempotent (one batch), so pages call it before reading
 * rather than every place that creates a booth having to remember it.
 * Rows that no longer apply (a booth changed type) are kept, not deleted: they
 * may hold a file someone sent.
 */
export async function syncRequirements(db: Db, boothId?: number): Promise<void> {
  await db.batch(
    REQUIREMENTS.map((def) => ({
      text: `INSERT OR IGNORE INTO booth_requirements (booth_id, kind)
             SELECT id, $1 FROM booths
             WHERE booth_type IN (SELECT value FROM json_each($2)) AND ($3 IS NULL OR id = $3)`,
      params: [def.kind, JSON.stringify(def.appliesTo), boothId ?? null],
    })),
  );
}

export type ChecklistItem = {
  id: number;
  kind: string;
  def: RequirementDef | null;
  status: string;
  expires_on: string | null;
  notes: string | null;
  reviewed_by: string | null;
  document_id: number | null;
  document_name: string | null;
  updated_at: string;
};

export type BoothSummary = {
  id: number;
  organization_id: number;
  organization_name: string;
  festival_year: number;
  booth_type: string;
  status: string;
  booth_number: string | null;
  booth_size: string | null;
  link_version: number;
};

const order = (kind: string) => {
  const index = REQUIREMENTS.findIndex((def) => def.kind === kind);
  return index < 0 ? REQUIREMENTS.length : index;
};

export async function getBooth(db: Db, boothId: number): Promise<BoothSummary | null> {
  const rows = await db.query<BoothSummary & Row>(
    `SELECT b.id, b.organization_id, org.name AS organization_name, b.festival_year, b.booth_type,
            b.status, b.booth_number, b.booth_size, b.link_version
     FROM booths b JOIN organizations org ON org.id = b.organization_id WHERE b.id = $1`,
    [boothId],
  );
  return rows[0] ?? null;
}

export async function boothChecklist(db: Db, boothId: number): Promise<ChecklistItem[]> {
  await syncRequirements(db, boothId);
  const rows = await db.query<Omit<ChecklistItem, "def"> & Row>(
    `SELECT r.id, r.kind, r.status, r.expires_on, r.notes, r.reviewed_by, r.document_id,
            r.updated_at, d.filename AS document_name
     FROM booth_requirements r LEFT JOIN documents d ON d.id = r.document_id
     WHERE r.booth_id = $1`,
    [boothId],
  );
  return rows
    .map((row) => ({ ...row, def: requirementDef(row.kind) }))
    .sort((a, b) => order(a.kind) - order(b.kind));
}

export type RequirementUpdate = { status: string; expires_on: string | null; notes: string | null };

export function parseRequirementUpdate(
  get: (name: string) => string | null,
): { ok: true; value: RequirementUpdate } | { ok: false; error: string } {
  const status = (get("status") ?? "").trim();
  const expires = (get("expires_on") ?? "").trim();
  const notes = (get("notes") ?? "").trim();
  if (!isRequirementStatus(status)) return { ok: false, error: "Pick a status." };
  if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) {
    return { ok: false, error: "Use a date for the expiry." };
  }
  if (notes.length > 2000) return { ok: false, error: "That note is too long." };
  return { ok: true, value: { status, expires_on: expires || null, notes: notes || null } };
}

export async function updateRequirement(
  db: Db,
  id: number,
  update: RequirementUpdate,
  reviewer: string,
): Promise<void> {
  await db.query(
    `UPDATE booth_requirements SET status = $1, expires_on = $2, notes = $3, reviewed_by = $4,
     updated_at = ${NOW} WHERE id = $5`,
    [update.status, update.expires_on, update.notes, reviewer, id],
  );
}

/**
 * Point a checklist item at a newly uploaded file. A file from the vendor
 * puts the item back in front of the committee for review, even if an older
 * one had been approved.
 */
export async function attachToRequirement(
  db: Db,
  requirementId: number,
  documentId: number,
  status: "submitted" | "approved" = "submitted",
): Promise<void> {
  await db.query(
    `UPDATE booth_requirements SET document_id = $1, status = $2, updated_at = ${NOW} WHERE id = $3`,
    [documentId, status, requirementId],
  );
}

export async function getRequirement(
  db: Db,
  id: number,
): Promise<{ id: number; booth_id: number; kind: string; status: string } | null> {
  const rows = await db.query<{ id: number; booth_id: number; kind: string; status: string }>(
    "SELECT id, booth_id, kind, status FROM booth_requirements WHERE id = $1",
    [id],
  );
  return rows[0] ?? null;
}

/** Invalidate every vendor link sent for this booth. */
export async function rotateVendorLink(db: Db, boothId: number): Promise<void> {
  await db.query(
    `UPDATE booths SET link_version = link_version + 1, updated_at = ${NOW} WHERE id = $1`,
    [boothId],
  );
}

/** Addresses on file for a booth's vendor: the organization's and its contacts', minus do-not-contact. */
export async function vendorEmails(db: Db, organizationId: number): Promise<string[]> {
  const rows = await db.query(
    `SELECT email, 0 AS do_not_contact FROM organizations WHERE id = $1
     UNION ALL
     SELECT email, do_not_contact FROM contacts WHERE organization_id = $1`,
    [organizationId],
  );
  return emailList(rows);
}

/* ------------------------------------------------------------ dates ---- */

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Today's date at Echo Park Lake, as YYYY-MM-DD. */
export function festivalToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000,
  );
}

export type FestivalStart = { startsOn: string; from: "admin" | "site" } | null;

/**
 * The first day of the festival: what the committee set in the back office,
 * else the date in `config/site.ts` once it is confirmed there, else unknown.
 * Never guessed: a countdown to a made-up date sends vendors the wrong deadline.
 */
export async function festivalStart(db: Db, year: number): Promise<FestivalStart> {
  const rows = await db.query<{ starts_on: string }>(
    "SELECT starts_on FROM festival_dates WHERE festival_year = $1",
    [year],
  );
  if (rows[0]) return { startsOn: rows[0].starts_on, from: "admin" };
  const fromSite = site.dates.startsAt?.slice(0, 10);
  if (site.dates.confirmed && fromSite && Number(fromSite.slice(0, 4)) === year) {
    return { startsOn: fromSite, from: "site" };
  }
  return null;
}

export async function setFestivalStart(db: Db, year: number, startsOn: string | null) {
  if (!startsOn) {
    await db.query("DELETE FROM festival_dates WHERE festival_year = $1", [year]);
    return;
  }
  await db.query(
    `INSERT INTO festival_dates (festival_year, starts_on) VALUES ($1, $2)
     ON CONFLICT (festival_year) DO UPDATE SET starts_on = excluded.starts_on, updated_at = ${NOW}`,
    [year, startsOn],
  );
}

/* ------------------------------------------------- missing documents ---- */

export type Problem = {
  requirementId: number;
  kind: string;
  label: string;
  status: string;
  expires_on: string | null;
  /** waiting on the vendor, or on the committee to review what came in */
  waitingOn: "vendor" | "committee";
  reason: string;
};

export type BoothProblems = {
  boothId: number;
  organizationId: number;
  organizationName: string;
  boothType: string;
  boothNumber: string | null;
  email: string | null;
  problems: Problem[];
};

/**
 * Every approved or confirmed booth for the year with something outstanding:
 * an item missing or sent back, a file waiting for review, or paper that
 * expires before the festival is over.
 */
export async function missingDocuments(
  db: Db,
  year: number,
  festivalStartsOn: string | null,
  today: string,
): Promise<BoothProblems[]> {
  await syncRequirements(db);
  // Paper must still be valid on the last day; the festival runs two days.
  const validThrough = festivalStartsOn ? addDays(festivalStartsOn, 1) : today;
  const rows = await db.query<{
    booth_id: number;
    organization_id: number;
    organization_name: string;
    booth_type: string;
    booth_number: string | null;
    email: string | null;
    requirement_id: number;
    kind: string;
    status: string;
    expires_on: string | null;
  }>(
    `SELECT b.id AS booth_id, b.organization_id, org.name AS organization_name, b.booth_type,
            b.booth_number, org.email, r.id AS requirement_id, r.kind, r.status, r.expires_on
     FROM booths b
     JOIN organizations org ON org.id = b.organization_id
     JOIN booth_requirements r ON r.booth_id = b.id
     WHERE b.festival_year = $1
       AND b.status IN (SELECT value FROM json_each($2))
       AND (r.status NOT IN (SELECT value FROM json_each($3))
            OR (r.status = 'approved' AND r.expires_on IS NOT NULL AND r.expires_on < $4))
     ORDER BY lower(org.name), b.id`,
    [year, JSON.stringify(CHASED_BOOTH_STATUSES), JSON.stringify(DONE_STATUSES), validThrough],
  );

  const byBooth = new Map<number, BoothProblems>();
  for (const row of rows) {
    const def = requirementDef(row.kind);
    // An item that does not apply to this booth type and was never touched is noise.
    if (def && !def.appliesTo.includes(row.booth_type) && row.status === "missing") continue;
    let booth = byBooth.get(row.booth_id);
    if (!booth) {
      booth = {
        boothId: row.booth_id,
        organizationId: row.organization_id,
        organizationName: row.organization_name,
        boothType: row.booth_type,
        boothNumber: row.booth_number,
        email: row.email,
        problems: [],
      };
      byBooth.set(row.booth_id, booth);
    }
    const expired = row.status === "approved";
    booth.problems.push({
      requirementId: row.requirement_id,
      kind: row.kind,
      label: def?.label ?? row.kind,
      status: row.status,
      expires_on: row.expires_on,
      waitingOn: row.status === "submitted" ? "committee" : "vendor",
      reason: expired
        ? `Expires ${row.expires_on}, before the festival ends`
        : row.status === "submitted"
          ? "Sent in, needs review"
          : row.status === "rejected"
            ? "Sent back, needs redoing"
            : "Not received",
    });
  }
  for (const booth of byBooth.values())
    booth.problems.sort((a, b) => order(a.kind) - order(b.kind));
  return [...byBooth.values()];
}

/** Booths on the map: the ones taking part, approved or confirmed. */
export async function mapBooths(db: Db, year: number): Promise<MapBooth[]> {
  return db.query<MapBooth & Row>(
    `SELECT b.id, b.booth_number, b.booth_type, b.booth_size, org.name AS organization_name
     FROM booths b JOIN organizations org ON org.id = b.organization_id
     WHERE b.festival_year = $1 AND b.status IN (SELECT value FROM json_each($2))`,
    [year, JSON.stringify(CHASED_BOOTH_STATUSES)],
  );
}
