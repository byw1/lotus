import { compareRows, SHARED_TIER_BENEFIT, sponsorTiers } from "@/config/sponsorship";

import type { EntityDef, FieldDef, Option } from "./entities";

/**
 * The money side of the operations backend: what sponsors were promised and
 * whether they got it, invoices and IRS acknowledgments, the festival budget,
 * and the grant calendar (reminders, reports owed, application packets).
 *
 * Kept apart from `entities.ts` so the money workstream can grow without
 * touching every other record type. `entities.ts` pulls these in with one
 * line each. Only types are imported from there, so there is no import cycle
 * at runtime.
 */

const o = (...pairs: [string, string][]): Option[] =>
  pairs.map(([value, label]) => ({ value, label }));

// ---------------------------------------------------------------------------
// Extra fields on existing records
// ---------------------------------------------------------------------------

/** Appended to the sponsorship form: invoice, payment, acknowledgment, report. */
export const sponsorshipMoneyFields: readonly FieldDef[] = [
  {
    name: "invoice_number",
    label: "Invoice number",
    type: "text",
    hint: "Left blank, the printable invoice uses LF-<year>-<record number>.",
  },
  { name: "invoiced_on", label: "Invoice sent", type: "date" },
  { name: "invoice_due_on", label: "Invoice due", type: "date" },
  { name: "paid_on", label: "Payment received", type: "date" },
  {
    name: "benefits_value_cents",
    label: "Good-faith value of benefits received",
    type: "money",
    hint: "For the IRS acknowledgment letter. Enter 0 if the sponsor received nothing of value beyond recognition of their name or logo (a qualified sponsorship payment). Advertising, booth space and tickets usually have a value. Ask the board's tax adviser if unsure.",
  },
  {
    name: "benefits_description",
    label: "Benefits received, for the letter",
    type: "textarea",
    hint: "e.g. “A 10' × 10' booth and a quarter-page advertisement in the program.” Leave blank to list the benefits checklist.",
  },
  { name: "acknowledged_on", label: "Acknowledgment letter sent", type: "date" },
  {
    name: "report_notes",
    label: "Post-festival report notes",
    type: "textarea",
    hint: "Attendance, photo links, press, anything the sponsor should hear after the festival. Printed on their report.",
  },
  { name: "report_sent_on", label: "Post-festival report sent", type: "date" },
];

/** Appended to the grant form: what is owed after an award. */
export const grantMoneyFields: readonly FieldDef[] = [
  { name: "report_due_on", label: "Report due", type: "date" },
  { name: "report_submitted_on", label: "Report submitted", type: "date" },
  {
    name: "report_requirements",
    label: "What the report needs",
    type: "textarea",
    hint: "Copy it from the award letter or the funder's guidelines.",
  },
];

// ---------------------------------------------------------------------------
// Budget
// ---------------------------------------------------------------------------

export const BUDGET_KINDS = o(["income", "Income"], ["expense", "Expense"]);

export const BUDGET_CATEGORIES = o(
  ["sponsorships", "Income · Sponsorships"],
  ["grants", "Income · Grants and public funds"],
  ["booth-fees", "Income · Booth and vendor fees"],
  ["donations", "Income · Donations"],
  ["merchandise", "Income · Merchandise and sales"],
  ["other-income", "Income · Other"],
  ["permits", "Expense · City fees and permits"],
  ["production", "Expense · Stage, sound and lighting"],
  ["performers", "Expense · Performers and program"],
  ["dragon-boats", "Expense · Dragon boat races"],
  ["security", "Expense · Security and safety"],
  ["sanitation", "Expense · Sanitation and cleanup"],
  ["insurance", "Expense · Insurance"],
  ["marketing", "Expense · Marketing and printing"],
  ["supplies", "Expense · Supplies and equipment"],
  ["volunteers", "Expense · Volunteers and hospitality"],
  ["admin", "Expense · Administration and fees"],
  ["other", "Expense · Other"],
);

export const BUDGET_STATUSES = o(
  ["planned", "Planned"],
  ["committed", "Committed"],
  ["invoiced", "Invoiced"],
  ["paid", "Paid or received"],
  ["cancelled", "Cancelled"],
);

export type MoneyEntityKey = "budget" | "benefits" | "packet";

export const moneyEntities: Record<MoneyEntityKey, EntityDef> = {
  budget: {
    key: "budget",
    table: "budget_lines",
    singular: "Budget line",
    plural: "Budget and ledger",
    description:
      "The festival budget, one line per income or expense, with what was planned and what actually came in or went out. The Money page adds it up.",
    titleField: "description",
    search: ["description", "notes"],
    orderBy: "t.festival_year DESC, t.kind DESC, t.category, t.id",
    fields: [
      { name: "description", label: "What", type: "text", required: true, list: true },
      {
        name: "festival_year",
        label: "Festival year",
        type: "year",
        required: true,
        list: true,
        filter: true,
      },
      {
        name: "kind",
        label: "Income or expense",
        type: "select",
        options: BUDGET_KINDS,
        list: true,
        filter: true,
        defaultValue: "expense",
      },
      {
        name: "category",
        label: "Category",
        type: "select",
        options: BUDGET_CATEGORIES,
        list: true,
        filter: true,
        defaultValue: "other",
      },
      { name: "budget_cents", label: "Budgeted", type: "money", list: true },
      { name: "actual_cents", label: "Actual", type: "money", list: true },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: BUDGET_STATUSES,
        list: true,
        filter: true,
        defaultValue: "planned",
      },
      { name: "organization_id", label: "Paid to or received from", type: "organization" },
      { name: "paid_on", label: "Paid or received on", type: "date" },
      { name: "notes", label: "Notes", type: "textarea" },
      {
        name: "source",
        label: "Source",
        type: "textarea",
        hint: "The invoice, receipt, quote or board vote this number comes from.",
      },
    ],
  },
  // The two checklists. They are edited on their sponsorship's or grant's
  // page, not from the nav; they are entities so their edits land in Recent
  // changes and can be undone like any other record.
  benefits: {
    key: "benefits",
    table: "sponsor_benefits",
    singular: "Sponsor benefit",
    plural: "Sponsor benefits",
    description:
      "What each sponsor was promised and whether it was delivered. Edit them on the sponsorship's page.",
    titleField: "item",
    search: ["item", "detail", "proof"],
    orderBy: "t.sponsorship_id DESC, t.sort, t.id",
    noCreate: true,
    fields: [
      { name: "item", label: "Benefit", type: "text", required: true, list: true },
      { name: "detail", label: "Detail", type: "text", list: true },
      { name: "done", label: "Delivered", type: "bool", list: true },
      { name: "done_on", label: "Delivered on", type: "date", list: true },
      { name: "proof", label: "Proof", type: "textarea" },
      { name: "sponsorship_id", label: "Sponsorship number", type: "text", required: true },
      { name: "sort", label: "Order", type: "text" },
    ],
  },
  packet: {
    key: "packet",
    table: "grant_packet_items",
    singular: "Packet item",
    plural: "Grant packet items",
    description: "What each grant application needs. Edit them on the grant's page.",
    titleField: "item",
    search: ["item", "link"],
    orderBy: "t.grant_id DESC, t.sort, t.id",
    noCreate: true,
    fields: [
      { name: "item", label: "Item", type: "text", required: true, list: true },
      { name: "done", label: "Ready", type: "bool", list: true },
      { name: "link", label: "Link", type: "text", list: true },
      { name: "grant_id", label: "Grant number", type: "text", required: true },
      { name: "sort", label: "Order", type: "text" },
    ],
  },
};

// ---------------------------------------------------------------------------
// Sponsor benefits: the checklist each tier promises
// ---------------------------------------------------------------------------

export type BenefitTemplate = { item: string; detail: string | null };

/**
 * What a tier promises, read from `config/sponsorship.ts` — the same data the
 * public /sponsors page shows — so the checklist can never promise more or
 * less than the packet does.
 */
export function benefitsForLevel(level: string): BenefitTemplate[] {
  const tier = sponsorTiers.find((candidate) => candidate.id === level);
  if (!tier) return [];
  const items: BenefitTemplate[] = [];
  for (const row of compareRows) {
    const detail = tier.compare[row.key];
    if (detail) items.push({ item: row.label, detail });
  }
  for (const extra of tier.also) items.push({ item: extra, detail: null });
  items.push({ item: SHARED_TIER_BENEFIT, detail: null });
  return items;
}

// ---------------------------------------------------------------------------
// Grants: application packets and reminders
// ---------------------------------------------------------------------------

/**
 * What most arts and community grant applications ask for. A starting list;
 * delete what a funder does not want and add what it does.
 */
export const DEFAULT_PACKET_ITEMS: readonly string[] = [
  "IRS determination letter (501(c)(3))",
  "Most recent Form 990 or 990-EZ",
  "Board of directors list with affiliations",
  "Organizational budget (current year)",
  "Project budget for the festival",
  "Narrative: need, program, audience, outcomes",
  "Letters of support",
  "Work samples: photos, video, press",
  "W-9",
  "Certificate of insurance",
  "Signed by an authorized officer",
];

/** Days before a deadline when a reminder fires. */
export const REMINDER_DAYS = [30, 14, 3] as const;

/**
 * The reminder a deadline is in, or null when it is more than 30 days away or
 * already past. 20 days out is "30-day", 10 days out is "14-day".
 */
export function reminderWindow(daysLeft: number): (typeof REMINDER_DAYS)[number] | null {
  if (daysLeft < 0) return null;
  let window: (typeof REMINDER_DAYS)[number] | null = null;
  for (const days of REMINDER_DAYS) if (daysLeft <= days) window = days;
  return window;
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
