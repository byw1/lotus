/**
 * Vendor compliance: what each booth has to hand in before the festival.
 *
 * The checklist is data, like the entity definitions in `entities.ts`: adding
 * a requirement is one entry here. Which booth types need which item follows
 * what the festival tells vendors on the website (`config/faq.ts`): food
 * vendors need a Los Angeles County temporary food facility permit and a
 * Los Angeles Fire Department special permit; anyone selling needs a
 * California seller's permit on display; every booth carries insurance and
 * pays its fee.
 */

export type RequirementKind = "food_facility" | "fire" | "sellers_permit" | "insurance" | "fee";

export type RequirementDef = {
  kind: RequirementKind;
  label: string;
  /** What to tell the vendor about it, on their self-serve page. */
  help: string;
  /** Booth types (values of BOOTH_TYPES) that need it. */
  appliesTo: readonly string[];
  /** Whether the paper carries an expiry date worth tracking. */
  expires: boolean;
};

const ALL = ["food", "boutique", "community", "sponsor", "beer-garden", "eco", "other"] as const;

export const REQUIREMENTS: readonly RequirementDef[] = [
  {
    kind: "food_facility",
    label: "LA County temporary food facility permit",
    help: "Issued by the Los Angeles County Department of Public Health for this event. Upload the permit, or the application receipt until the permit arrives.",
    appliesTo: ["food", "beer-garden"],
    expires: true,
  },
  {
    kind: "fire",
    label: "LAFD special permit (cooking)",
    help: "The Los Angeles Fire Department permit for cooking or open flame in the booth.",
    appliesTo: ["food"],
    expires: true,
  },
  {
    kind: "sellers_permit",
    label: "California seller's permit",
    help: "From the California Department of Tax and Fee Administration. It has to be displayed in the booth; state staff check on the day.",
    appliesTo: ["food", "boutique", "beer-garden", "eco", "other"],
    expires: false,
  },
  {
    kind: "insurance",
    label: "Insurance certificate",
    help: "A certificate of liability insurance covering the festival dates.",
    appliesTo: ALL,
    expires: true,
  },
  {
    kind: "fee",
    label: "Booth fee paid",
    help: "The booth fee. Upload a receipt if you have one; the committee marks it paid when the money arrives.",
    appliesTo: ALL,
    expires: false,
  },
];

export const REQUIREMENT_STATUSES = [
  { value: "missing", label: "Missing" },
  { value: "submitted", label: "Sent in, needs review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Needs redoing" },
  { value: "waived", label: "Not needed" },
] as const;

export type RequirementStatus = (typeof REQUIREMENT_STATUSES)[number]["value"];

/** Badge colours per status, from the site's palette. */
export const STATUS_TONE: Record<string, string> = {
  missing: "bg-blush-soft text-rose-deep",
  rejected: "bg-blush-soft text-rose-deep",
  submitted: "bg-gold-soft text-gold-deep",
  approved: "bg-jade-soft text-jade-deep",
  waived: "bg-bg-sunken text-fg-muted",
};

/** Statuses that need nothing more from anyone. */
export const DONE_STATUSES: readonly RequirementStatus[] = ["approved", "waived"];

/** Booth statuses whose paperwork the committee is chasing. */
export const CHASED_BOOTH_STATUSES = ["approved", "confirmed"] as const;

export function requirementDef(kind: string): RequirementDef | null {
  return REQUIREMENTS.find((def) => def.kind === kind) ?? null;
}

export function requirementsFor(boothType: string): RequirementDef[] {
  return REQUIREMENTS.filter((def) => def.appliesTo.includes(boothType));
}

export function statusLabel(status: string): string {
  return REQUIREMENT_STATUSES.find((option) => option.value === status)?.label ?? status;
}

export function isRequirementStatus(value: string): value is RequirementStatus {
  return REQUIREMENT_STATUSES.some((option) => option.value === value);
}
