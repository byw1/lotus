import { site } from "@/config/site";
import { getDb, NOW, type Db } from "@/lib/db";

import { recordPeopleSubmission } from "./people";

/**
 * Website applications, kept in the operations database.
 *
 * Until now a vendor application existed only as an email in the committee's
 * inbox. When a database is configured, each one is also written here, so it
 * can be reviewed in the backend and turned into an organization, a contact
 * and a booth or sponsorship with one click instead of being retyped.
 */

/** Fields that are about catching bots, not about the applicant. */
const NOT_KEPT = new Set(["homepage", "startedAt", "turnstileToken"]);

export function submissionPayload(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).filter(([key]) => !NOT_KEPT.has(key)));
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function insertSubmission(
  db: Db,
  form: string,
  data: Record<string, unknown>,
): Promise<number> {
  const payload = submissionPayload(data);
  const rows = await db.query<{ id: number }>(
    `INSERT INTO submissions (form, name, email, organization, payload)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [
      form,
      str(payload.contactName),
      str(payload.email),
      str(payload.organization),
      JSON.stringify(payload),
    ],
  );
  return rows[0].id;
}

/**
 * Store a submission if a database is configured. Never throws: a database
 * problem must not cost an applicant their application, which also goes by
 * email. Returns whether it was stored.
 */
export async function recordSubmission(
  form: string,
  data: Record<string, unknown>,
): Promise<boolean> {
  try {
    const db = await getDb();
    if (!db) return false;
    const id = await insertSubmission(db, form, data);
    // Performer, dragon boat and volunteer forms also open a working record.
    await recordPeopleSubmission(db, form, submissionPayload(data), id, site.year).catch((error) =>
      console.error("[crm] could not open a record for a website submission", error),
    );
    return true;
  } catch (error) {
    console.error("[crm] could not store a website submission", error);
    return false;
  }
}

const BOOTH_TYPE_FOR: Record<string, string> = {
  business: "boutique",
  boutique: "boutique",
  artisan: "boutique",
  nonprofit: "community",
  government: "community",
  eco: "eco",
};

const SPONSOR_LEVEL_FOR: Record<string, string> = {
  title: "white-lotus",
  venue: "pink-lotus",
  corporate: "red-lotus",
  supporting: "green-lotus",
  "in-kind": "in-kind",
  unsure: "undecided",
};

/**
 * Turn a submission into CRM records: the organization (matched by name, or
 * created), the person as a contact, and — for vendor, food and sponsor forms
 * — a booth or sponsorship row for `year`. Returns the organization id.
 */
export async function addSubmissionToCrm(db: Db, id: number, year: number): Promise<number> {
  const [submission] = await db.query<{
    form: string;
    name: string | null;
    email: string | null;
    organization: string | null;
    payload: Record<string, unknown>;
  }>("SELECT form, name, email, organization, payload FROM submissions WHERE id = $1", [id]);
  if (!submission) throw new Error("Submission not found");

  const payload =
    typeof submission.payload === "string" ? JSON.parse(submission.payload) : submission.payload;
  const orgName =
    submission.organization ?? submission.name ?? submission.email ?? `Submission ${id}`;
  const source = `Website ${submission.form} form, submission #${id}`;

  const kind =
    submission.form === "sponsor"
      ? "company"
      : submission.form === "performer"
        ? "performer"
        : payload.boothType === "nonprofit"
          ? "nonprofit"
          : payload.boothType === "government"
            ? "government"
            : "small-business";

  const [org] = await db.query<{ id: number }>(
    `INSERT INTO organizations (name, kind, website, tags, source)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (lower(name)) DO UPDATE SET updated_at = ${NOW}
     RETURNING id`,
    [orgName, kind, str(payload.website), `website-${submission.form}`, source],
  );

  if (submission.name) {
    const existing = await db.query(
      "SELECT id FROM contacts WHERE organization_id = $1 AND lower(coalesce(email, '')) = lower(coalesce($2, ''))",
      [org.id, submission.email],
    );
    if (!existing.length) {
      await db.query(
        `INSERT INTO contacts (name, organization_id, title, email, phone, source)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [submission.name, org.id, str(payload.role), submission.email, str(payload.phone), source],
      );
    }
  }

  if (submission.form === "vendor" || submission.form === "foodBooth") {
    const boothType =
      submission.form === "foodBooth"
        ? "food"
        : (BOOTH_TYPE_FOR[String(payload.boothType)] ?? "other");
    await db.query(
      `INSERT INTO booths (organization_id, festival_year, booth_type, status, notes, source)
       VALUES ($1, $2, $3, 'applied', $4, $5)`,
      [
        org.id,
        year,
        boothType,
        str(payload.productDescription) ?? str(payload.menuHighlights),
        source,
      ],
    );
  } else if (submission.form === "sponsor") {
    await db.query(
      `INSERT INTO sponsorships (organization_id, festival_year, level, stage, in_kind_description, notes, source)
       VALUES ($1, $2, $3, 'contacted', $4, $5, $6)`,
      [
        org.id,
        year,
        SPONSOR_LEVEL_FOR[String(payload.interest)] ?? "undecided",
        str(payload.inKindDescription),
        str(payload.message),
        source,
      ],
    );
  }

  await db.query(
    `UPDATE submissions SET status = 'added', organization_id = $1, updated_at = ${NOW} WHERE id = $2`,
    [org.id, id],
  );
  return org.id;
}
