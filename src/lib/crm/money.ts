import type { Db, Row, Statement } from "@/lib/db";

import {
  benefitsForLevel,
  daysBetween,
  DEFAULT_PACKET_ITEMS,
  reminderWindow,
} from "./entities-money";
import { entities } from "./entities";
import { createRecord, deleteRecord, updateRecord } from "./repo";
import { formatMoney } from "./values";

/**
 * Insert many checklist rows in one round trip, each with its own entry in
 * the change history under one batch id, so undo can take back the whole
 * fill. Used instead of `createRecord` per row to stay well inside D1's limit
 * on queries per request.
 */
function insertLogged(
  table: string,
  parentColumn: string,
  parentId: number,
  rows: Record<string, unknown>[],
  author: string | null | undefined,
  batch: string,
): Statement[] {
  return rows.flatMap((row) => {
    const values: Record<string, unknown> = { [parentColumn]: parentId, ...row };
    const columns = Object.keys(values);
    return [
      {
        text: `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")})`,
        params: columns.map((column) => values[column]),
      },
      {
        text: `INSERT INTO changes (table_name, record_id, action, label, before, after, author, batch)
               VALUES ($1, (SELECT id FROM ${table} WHERE ${parentColumn} = $2 AND lower(item) = lower($3)),
                       'create', $3, NULL, $4, $5, $6)`,
        params: [table, parentId, row.item, JSON.stringify(values), author ?? null, batch],
      },
    ];
  });
}

/**
 * Reads and writes for the money workstream: sponsor benefit checklists,
 * invoices and acknowledgments, the budget, and the grant calendar.
 *
 * Like `repo.ts`, every function takes the `Db`, so tests use in-memory SQLite.
 */

// ---------------------------------------------------------------------------
// Sponsor benefits
// ---------------------------------------------------------------------------

export type Benefit = {
  id: number;
  sponsorship_id: number;
  item: string;
  detail: string | null;
  done: number;
  done_on: string | null;
  proof: string | null;
  sort: number;
};

export async function listBenefits(db: Db, sponsorshipId: number): Promise<Benefit[]> {
  return db.query<Benefit>(
    "SELECT * FROM sponsor_benefits WHERE sponsorship_id = $1 ORDER BY sort, id",
    [sponsorshipId],
  );
}

/**
 * Add the sponsorship's tier benefits to its checklist. Items already on the
 * list (by name) are left alone, so running it again after a tier change only
 * adds what is new. Returns how many were added.
 */
export async function addTierBenefits(
  db: Db,
  sponsorshipId: number,
  author?: string | null,
): Promise<number> {
  const [sponsorship] = await db.query<{ level: string }>(
    "SELECT level FROM sponsorships WHERE id = $1",
    [sponsorshipId],
  );
  if (!sponsorship) return 0;
  const existing = await listBenefits(db, sponsorshipId);
  const have = new Set(existing.map((benefit) => benefit.item.toLowerCase()));
  const start = existing.reduce((max, benefit) => Math.max(max, benefit.sort), 0);
  const fresh = benefitsForLevel(sponsorship.level).filter(
    (template) => !have.has(template.item.toLowerCase()),
  );
  await db.batch(
    insertLogged(
      "sponsor_benefits",
      "sponsorship_id",
      sponsorshipId,
      fresh.map((template, index) => ({
        item: template.item,
        detail: template.detail,
        sort: start + index + 1,
      })),
      author,
      `benefits-${sponsorshipId}-${Date.now()}`,
    ),
  );
  return fresh.length;
}

export async function addBenefit(
  db: Db,
  sponsorshipId: number,
  item: string,
  detail: string | null,
  author?: string | null,
): Promise<void> {
  const existing = await listBenefits(db, sponsorshipId);
  if (existing.some((benefit) => benefit.item.toLowerCase() === item.toLowerCase())) return;
  const sort = existing.reduce((max, benefit) => Math.max(max, benefit.sort), 0) + 1;
  await createRecord(
    db,
    entities.benefits,
    { sponsorship_id: sponsorshipId, item, detail, sort },
    author,
  );
}

/** Mark a benefit delivered (dated `today`) or not, with optional proof. */
export async function setBenefitDone(
  db: Db,
  id: number,
  done: boolean,
  today: string,
  proof?: string | null,
  author?: string | null,
): Promise<void> {
  await updateRecord(
    db,
    entities.benefits,
    id,
    { done: done ? 1 : 0, done_on: done ? today : null, ...(proof ? { proof } : {}) },
    author,
  );
}

export async function deleteBenefit(db: Db, id: number, author?: string | null): Promise<void> {
  await deleteRecord(db, entities.benefits, id, author);
}

/** Which sponsorship a benefit belongs to, so actions can send people back there. */
export async function benefitOwner(db: Db, id: number): Promise<number | null> {
  const [row] = await db.query<{ sponsorship_id: number }>(
    "SELECT sponsorship_id FROM sponsor_benefits WHERE id = $1",
    [id],
  );
  return row ? Number(row.sponsorship_id) : null;
}

// ---------------------------------------------------------------------------
// Sponsorship paperwork: invoice, IRS acknowledgment, post-festival report
// ---------------------------------------------------------------------------

export type SponsorPaperwork = {
  sponsorship: Row;
  organization: Row;
  benefits: Benefit[];
};

export async function sponsorPaperwork(db: Db, id: number): Promise<SponsorPaperwork | null> {
  const [sponsorship] = await db.query("SELECT * FROM sponsorships WHERE id = $1", [id]);
  if (!sponsorship) return null;
  const [[organization], benefits] = await Promise.all([
    db.query("SELECT * FROM organizations WHERE id = $1", [sponsorship.organization_id]),
    listBenefits(db, id),
  ]);
  return { sponsorship, organization: organization ?? { name: "Unknown sponsor" }, benefits };
}

export function invoiceNumber(sponsorship: Row): string {
  const set = typeof sponsorship.invoice_number === "string" && sponsorship.invoice_number.trim();
  return set || `LF-${sponsorship.festival_year}-${String(sponsorship.id).padStart(4, "0")}`;
}

/**
 * The paragraphs the IRS requires in a written acknowledgment of a gift of
 * $250 or more: the organization's name, the cash amount, a description (not
 * a value) of any non-cash gift, and either a statement that nothing was given
 * in return or a description and good-faith estimate of what was.
 * Source: https://www.irs.gov/charities-non-profits/charitable-organizations/charitable-contributions-written-acknowledgments
 * and IRS Publication 1771 for the quid pro quo wording.
 *
 * Returns `missing` instead of a letter when a required fact is not on file,
 * because a letter that guesses is worse than no letter.
 */
export type Acknowledgment =
  | { ok: true; paragraphs: string[]; cashCents: number; belowThreshold: boolean }
  | { ok: false; missing: string[] };

export function acknowledgmentText(
  paperwork: SponsorPaperwork,
  legalName: string,
  ein: string,
): Acknowledgment {
  const { sponsorship, organization, benefits } = paperwork;
  const cash = Number(sponsorship.amount_cents ?? 0);
  const inKind =
    typeof sponsorship.in_kind_description === "string"
      ? sponsorship.in_kind_description.trim()
      : "";
  const value = sponsorship.benefits_value_cents;

  const missing: string[] = [];
  if (!cash && !inKind) missing.push("a cash amount or an in-kind description");
  if (value === null || value === undefined)
    missing.push("the good-faith value of benefits received (enter 0 if none)");
  if (!sponsorship.paid_on) missing.push("the date payment was received");
  if (missing.length) return { ok: false, missing };

  const received = new Date(`${sponsorship.paid_on}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const gift = [
    cash ? `a cash contribution of ${formatMoney(cash)}` : null,
    inKind ? `a non-cash contribution described as: ${inKind}` : null,
  ]
    .filter(Boolean)
    .join(", and ");

  const paragraphs = [
    `Thank you for your support of the ${sponsorship.festival_year} Los Angeles Lotus Festival. ${legalName} (EIN ${ein}), a 501(c)(3) public charity, acknowledges receipt on ${received} of ${gift} from ${organization.name}.`,
  ];

  const valueCents = Number(value);
  if (valueCents === 0) {
    paragraphs.push(
      `No goods or services were provided in exchange for this contribution, other than acknowledgment of ${organization.name}'s name or logo in connection with the festival.`,
    );
  } else {
    const described =
      (typeof sponsorship.benefits_description === "string" &&
        sponsorship.benefits_description.trim()) ||
      benefits.map((benefit) => benefit.detail ?? benefit.item).join("; ");
    paragraphs.push(
      `In exchange for this contribution, ${legalName} provided the following goods or services: ${described || "[describe the benefits]"}. Our good-faith estimate of their value is ${formatMoney(valueCents)}.`,
    );
    if (cash)
      paragraphs.push(
        `The amount of your contribution that is deductible for federal income tax purposes is limited to the excess of the money contributed over the value of the goods or services provided, that is ${formatMoney(Math.max(cash - valueCents, 0))}.`,
      );
  }
  paragraphs.push("Please keep this letter for your tax records.");

  return { ok: true, paragraphs, cashCents: cash, belowThreshold: cash > 0 && cash < 25_000 };
}

// ---------------------------------------------------------------------------
// Grant application packets
// ---------------------------------------------------------------------------

export type PacketItem = {
  id: number;
  grant_id: number;
  item: string;
  done: number;
  link: string | null;
  document_id: number | null;
  sort: number;
};

export async function listPacket(db: Db, grantId: number): Promise<PacketItem[]> {
  return db.query<PacketItem>(
    "SELECT * FROM grant_packet_items WHERE grant_id = $1 ORDER BY sort, id",
    [grantId],
  );
}

export async function addDefaultPacket(
  db: Db,
  grantId: number,
  author?: string | null,
): Promise<number> {
  const existing = await listPacket(db, grantId);
  const have = new Set(existing.map((item) => item.item.toLowerCase()));
  const start = existing.reduce((max, item) => Math.max(max, item.sort), 0);
  const fresh = DEFAULT_PACKET_ITEMS.filter((item) => !have.has(item.toLowerCase()));
  await db.batch(
    insertLogged(
      "grant_packet_items",
      "grant_id",
      grantId,
      fresh.map((item, index) => ({ item, sort: start + index + 1 })),
      author,
      `packet-${grantId}-${Date.now()}`,
    ),
  );
  return fresh.length;
}

export async function addPacketItem(
  db: Db,
  grantId: number,
  item: string,
  link: string | null,
  author?: string | null,
) {
  const existing = await listPacket(db, grantId);
  if (existing.some((row) => row.item.toLowerCase() === item.toLowerCase())) return;
  const sort = existing.reduce((max, row) => Math.max(max, row.sort), 0) + 1;
  await createRecord(db, entities.packet, { grant_id: grantId, item, link, sort }, author);
}

export async function setPacketItem(
  db: Db,
  id: number,
  done: boolean,
  link: string | null,
  author?: string | null,
): Promise<void> {
  await updateRecord(db, entities.packet, id, { done: done ? 1 : 0, link }, author);
}

export async function deletePacketItem(db: Db, id: number, author?: string | null): Promise<void> {
  await deleteRecord(db, entities.packet, id, author);
}

export async function packetItemOwner(db: Db, id: number): Promise<number | null> {
  const [row] = await db.query<{ grant_id: number }>(
    "SELECT grant_id FROM grant_packet_items WHERE id = $1",
    [id],
  );
  return row ? Number(row.grant_id) : null;
}

// ---------------------------------------------------------------------------
// Grant calendar: deadline reminders and reports owed
// ---------------------------------------------------------------------------

export type Reminder = {
  grantId: number;
  name: string;
  funder: string | null;
  kind: "deadline" | "report";
  due: string;
  daysLeft: number;
  window: 30 | 14 | 3 | null;
  packetDone: number;
  packetTotal: number;
};

const OPEN_STATUSES = ["researching", "planned", "drafting"];

/**
 * Application deadlines inside the 30-day window, and reports owed on awarded
 * grants (overdue ones included, since an overdue report is the one that
 * costs next year's grant). Soonest first.
 */
export async function grantCalendar(db: Db, today: string): Promise<Reminder[]> {
  const rows = await db.query<Row>(
    `SELECT g.id, g.name, g.status, g.deadline, g.report_due_on, g.report_submitted_on,
            org.name AS funder,
            (SELECT count(*) FROM grant_packet_items p WHERE p.grant_id = g.id) AS packet_total,
            (SELECT count(*) FROM grant_packet_items p WHERE p.grant_id = g.id AND p.done = 1) AS packet_done
     FROM grants g LEFT JOIN organizations org ON org.id = g.funder_id
     WHERE (g.status IN (${OPEN_STATUSES.map((_, i) => `$${i + 2}`).join(", ")})
            AND g.deadline >= $1 AND g.deadline <= date($1, '+30 days'))
        OR (g.status = 'awarded' AND g.report_due_on IS NOT NULL AND g.report_submitted_on IS NULL)`,
    [today, ...OPEN_STATUSES],
  );

  const out: Reminder[] = [];
  for (const row of rows) {
    const base = {
      grantId: Number(row.id),
      name: String(row.name),
      funder: (row.funder as string | null) ?? null,
      packetDone: Number(row.packet_done ?? 0),
      packetTotal: Number(row.packet_total ?? 0),
    };
    if (row.status === "awarded") {
      const due = String(row.report_due_on);
      const daysLeft = daysBetween(today, due);
      if (daysLeft > 30) continue;
      out.push({ ...base, kind: "report", due, daysLeft, window: reminderWindow(daysLeft) });
    } else {
      const due = String(row.deadline);
      const daysLeft = daysBetween(today, due);
      out.push({ ...base, kind: "deadline", due, daysLeft, window: reminderWindow(daysLeft) });
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function reminderLabel(reminder: Reminder): string {
  const what = reminder.kind === "report" ? "Report" : "Application";
  if (reminder.daysLeft < 0) return `${what} overdue by ${-reminder.daysLeft} days`;
  if (reminder.daysLeft === 0) return `${what} due today`;
  return `${what} due in ${reminder.daysLeft} day${reminder.daysLeft === 1 ? "" : "s"}`;
}

/** Plain-text digest of the calendar, for the reminder email. */
export function calendarDigest(reminders: Reminder[], baseUrl: string): string {
  if (!reminders.length) return "No grant deadlines or reports in the next 30 days.";
  return reminders
    .map(
      (reminder) =>
        `- ${reminderLabel(reminder)} (${reminder.due}): ${reminder.name}${reminder.funder ? `, ${reminder.funder}` : ""}` +
        (reminder.kind === "deadline" && reminder.packetTotal
          ? ` — packet ${reminder.packetDone}/${reminder.packetTotal}`
          : "") +
        `\n  ${baseUrl}/admin/grants/${reminder.grantId}`,
    )
    .join("\n");
}

// ---------------------------------------------------------------------------
// Budget vs actual
// ---------------------------------------------------------------------------

export type BudgetRow = {
  kind: string;
  category: string;
  budget: number;
  actual: number;
  lines: number;
};

export type BudgetSummary = {
  year: number;
  rows: BudgetRow[];
  income: { budget: number; actual: number };
  expense: { budget: number; actual: number };
  /** Sponsorship cash marked received (paid_on set), for comparison with the ledger. */
  sponsorCashReceived: number;
};

export async function budgetSummary(db: Db, year: number): Promise<BudgetSummary> {
  const [rows, sponsor] = await Promise.all([
    db.query<{ kind: string; category: string; budget: number; actual: number; lines: number }>(
      `SELECT kind, category, COALESCE(sum(budget_cents), 0) AS budget,
              COALESCE(sum(actual_cents), 0) AS actual, count(*) AS lines
       FROM budget_lines WHERE festival_year = $1 AND status <> 'cancelled'
       GROUP BY kind, category ORDER BY kind DESC, category`,
      [year],
    ),
    db.query<{ cash: number }>(
      `SELECT COALESCE(sum(amount_cents), 0) AS cash FROM sponsorships
       WHERE festival_year = $1 AND paid_on IS NOT NULL`,
      [year],
    ),
  ]);
  const normalized = rows.map((row) => ({
    kind: row.kind,
    category: row.category,
    budget: Number(row.budget),
    actual: Number(row.actual),
    lines: Number(row.lines),
  }));
  const total = (kind: string) =>
    normalized
      .filter((row) => row.kind === kind)
      .reduce(
        (sum, row) => ({ budget: sum.budget + row.budget, actual: sum.actual + row.actual }),
        {
          budget: 0,
          actual: 0,
        },
      );
  return {
    year,
    rows: normalized,
    income: total("income"),
    expense: total("expense"),
    sponsorCashReceived: Number(sponsor[0]?.cash ?? 0),
  };
}
