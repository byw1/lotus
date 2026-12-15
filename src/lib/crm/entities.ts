import { peopleEntities, type PeopleEntityKey } from "./entities-people";

/**
 * Every record the operations backend keeps, described as data.
 *
 * The list pages, the edit forms, validation, search and CSV export are all
 * generated from these definitions, so adding a field is one line here plus a
 * migration in `lib/db/migrations.ts`. Column names below are the only
 * identifiers that ever reach SQL; nothing from a request does.
 */

import {
  grantMoneyFields,
  moneyEntities,
  sponsorshipMoneyFields,
  type MoneyEntityKey,
} from "./entities-money";

export type Option = { value: string; label: string };

export type FieldType =
  | "text"
  | "textarea"
  | "email"
  | "url"
  | "tel"
  | "select"
  | "date"
  | "money"
  | "year"
  | "bool"
  | "organization";

export type FieldDef = {
  /** Column name. */
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: readonly Option[];
  hint?: string;
  /** Shown as a column on the list page. */
  list?: boolean;
  /** Offered as a filter on the list page (selects and years only). */
  filter?: boolean;
  /** Not editable in the form. */
  readOnly?: boolean;
  defaultValue?: string;
};

export type EntityKey =
  | "organizations"
  | "contacts"
  | "sponsorships"
  | "booths"
  | "grants"
  | "tasks"
  | "activities"
  | "submissions"
  | "answers"
  | PeopleEntityKey
  | MoneyEntityKey;

export type EntityDef = {
  key: EntityKey;
  table: string;
  singular: string;
  plural: string;
  description: string;
  /** Column used as the record's title. */
  titleField: string;
  fields: readonly FieldDef[];
  /** Columns searched by the list page's search box. */
  search: readonly string[];
  /** SQL ORDER BY over the list query, where the table is `t` and its organization `org`. */
  orderBy: string;
  /** Records arrive from the website rather than being created here. */
  noCreate?: boolean;
  /** A select field whose values make the columns of a board view. */
  boardField?: string;
};

const o = (...pairs: [string, string][]): Option[] =>
  pairs.map(([value, label]) => ({ value, label }));

export const ORG_KINDS = o(
  ["company", "Company"],
  ["foundation", "Foundation"],
  ["government", "Government agency"],
  ["elected", "Elected office"],
  ["consulate", "Consulate or cultural ministry"],
  ["media", "Media"],
  ["nonprofit", "Nonprofit or community group"],
  ["small-business", "Small business or vendor"],
  ["performer", "Performing group"],
  ["other", "Other"],
);

/** The tiers in `config/sponsorship.ts`, plus the ways money arrives outside them. */
export const SPONSOR_LEVELS = o(
  ["white-lotus", "White Lotus · $50,000"],
  ["pink-lotus", "Pink Lotus · $20,000"],
  ["red-lotus", "Red Lotus · $10,000"],
  ["green-lotus", "Green Lotus · $5,000"],
  ["speciality", "Speciality area"],
  ["in-kind", "In-kind"],
  ["undecided", "Not decided yet"],
);

export const SPONSOR_STAGES = o(
  ["prospect", "Prospect"],
  ["contacted", "Contacted"],
  ["meeting", "Meeting held"],
  ["proposal", "Proposal sent"],
  ["committed", "Verbally committed"],
  ["approved", "Commission approved"],
  ["paid", "Paid or delivered"],
  ["declined", "Declined"],
  ["past", "Past sponsor (history)"],
);

/** Stages that count toward money the festival can plan on. */
export const COMMITTED_STAGES = ["committed", "approved", "paid"];

export const BOOTH_TYPES = o(
  ["food", "Food booth, truck or cart"],
  ["boutique", "Boutique or merchandise"],
  ["community", "Community service (nonprofit / government)"],
  ["sponsor", "Sponsor booth"],
  ["beer-garden", "Beer and wine garden"],
  ["eco", "Eco-friendly area"],
  ["other", "Other"],
);

export const BOOTH_STATUSES = o(
  ["applied", "Applied"],
  ["reviewing", "Reviewing"],
  ["approved", "Approved"],
  ["waitlisted", "Waitlisted"],
  ["confirmed", "Confirmed (paperwork in)"],
  ["declined", "Declined"],
  ["withdrew", "Withdrew"],
  ["past", "Took part (history)"],
);

export const GRANT_KINDS = o(
  ["grant", "Grant"],
  ["public-funds", "Council or public funds"],
  ["in-kind", "In-kind program"],
  ["perk", "Nonprofit discount or perk"],
);

export const GRANT_STATUSES = o(
  ["researching", "Researching"],
  ["planned", "Planned"],
  ["drafting", "Drafting"],
  ["submitted", "Submitted"],
  ["awarded", "Awarded"],
  ["declined", "Declined"],
  ["missed", "Deadline passed"],
  ["on-hold", "On hold / suspended"],
  ["not-eligible", "Not eligible"],
);

export const TASK_AREAS = o(
  ["general", "General"],
  ["board", "Board and governance"],
  ["sponsors", "Sponsors"],
  ["grants", "Grants and funding"],
  ["vendors", "Vendors and food"],
  ["permits", "Permits and City"],
  ["program", "Program and performers"],
  ["volunteers", "Volunteers"],
  ["marketing", "Marketing and press"],
  ["logistics", "Logistics"],
);

export const TASK_STATUSES = o(["todo", "To do"], ["doing", "In progress"], ["done", "Done"]);

export const ACTIVITY_KINDS = o(
  ["note", "Note"],
  ["call", "Call"],
  ["email", "Email"],
  ["meeting", "Meeting"],
);

export const ANSWER_CATEGORIES = o(
  ["organization", "About the organization"],
  ["mission", "Mission and history"],
  ["program", "The festival program"],
  ["audience", "Audience and community served"],
  ["impact", "Impact and outcomes"],
  ["budget", "Budget and finances"],
  ["partners", "Partners and governance"],
  ["other", "Other"],
);

export const SUBMISSION_FORMS = o(
  ["vendor", "Vendor"],
  ["foodBooth", "Food booth"],
  ["sponsor", "Sponsor"],
  ["performer", "Performer"],
  ["dragonBoat", "Dragon boat"],
  ["volunteer", "Volunteer"],
  ["contact", "General enquiry"],
);

export const SUBMISSION_STATUSES = o(
  ["new", "New"],
  ["reviewed", "Reviewed"],
  ["added", "Added to CRM"],
  ["archived", "Archived"],
);

const notes: FieldDef = { name: "notes", label: "Notes", type: "textarea" };
const source: FieldDef = {
  name: "source",
  label: "Source",
  type: "textarea",
  hint: "Where this information came from — a link, a booklet page, a conversation. Keep it, so the next person can check it.",
};
const year = (required = true): FieldDef => ({
  name: "festival_year",
  label: "Festival year",
  type: "year",
  required,
  list: true,
  filter: true,
});

export const entities: Record<EntityKey, EntityDef> = {
  organizations: {
    key: "organizations",
    table: "organizations",
    singular: "Organization",
    plural: "Organizations",
    description:
      "Every company, agency, foundation, group and vendor the festival deals with. Sponsorships, booths and grants all hang off one of these.",
    titleField: "name",
    search: ["name", "tags", "notes", "website", "email"],
    orderBy: "lower(t.name)",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, list: true },
      {
        name: "kind",
        label: "Type",
        type: "select",
        options: ORG_KINDS,
        list: true,
        filter: true,
        defaultValue: "company",
      },
      {
        name: "tags",
        label: "Tags",
        type: "text",
        list: true,
        hint: "Comma-separated, e.g. past-sponsor, prospect, food, 2023-vendor.",
      },
      { name: "website", label: "Website", type: "url" },
      { name: "email", label: "General email", type: "email", list: true },
      { name: "phone", label: "Phone", type: "tel" },
      { name: "address", label: "Address", type: "textarea" },
      notes,
      source,
    ],
  },
  contacts: {
    key: "contacts",
    table: "contacts",
    singular: "Contact",
    plural: "Contacts",
    description: "People. Each can belong to an organization.",
    titleField: "name",
    search: ["name", "title", "email", "tags", "notes"],
    orderBy: "lower(t.name)",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, list: true },
      { name: "organization_id", label: "Organization", type: "organization", list: true },
      { name: "title", label: "Title or role", type: "text", list: true },
      { name: "email", label: "Email", type: "email", list: true },
      { name: "phone", label: "Phone", type: "tel", list: true },
      { name: "tags", label: "Tags", type: "text", hint: "Comma-separated." },
      { name: "do_not_contact", label: "Do not contact", type: "bool" },
      notes,
      source,
    ],
  },
  sponsorships: {
    key: "sponsorships",
    table: "sponsorships",
    singular: "Sponsorship",
    plural: "Sponsorships",
    description:
      "The sponsor pipeline, one row per organization per festival. Nothing is final until the Recreation and Parks Commission approves it.",
    titleField: "organization_id",
    search: ["notes", "next_step", "owner", "in_kind_description"],
    orderBy: "t.festival_year DESC, t.stage, t.id",
    boardField: "stage",
    fields: [
      {
        name: "organization_id",
        label: "Sponsor",
        type: "organization",
        required: true,
        list: true,
      },
      year(),
      {
        name: "level",
        label: "Level",
        type: "select",
        options: SPONSOR_LEVELS,
        list: true,
        filter: true,
        defaultValue: "undecided",
      },
      {
        name: "stage",
        label: "Stage",
        type: "select",
        options: SPONSOR_STAGES,
        list: true,
        filter: true,
        defaultValue: "prospect",
      },
      { name: "amount_cents", label: "Cash amount", type: "money", list: true },
      { name: "in_kind_cents", label: "In-kind value", type: "money" },
      { name: "in_kind_description", label: "In-kind description", type: "textarea" },
      { name: "owner", label: "Board lead", type: "text", list: true },
      { name: "next_step", label: "Next step", type: "text", list: true },
      { name: "next_step_due", label: "Next step due", type: "date", list: true },
      {
        name: "commission_report",
        label: "Commission board report",
        type: "text",
        hint: "The RAP board report number that approved it, e.g. 25-086.",
      },
      notes,
      source,
      ...sponsorshipMoneyFields,
    ],
  },
  booths: {
    key: "booths",
    table: "booths",
    singular: "Booth",
    plural: "Vendors and booths",
    description:
      "Food, boutique, community and sponsor booths, one row per vendor per festival, with the permits and payment the City checks.",
    titleField: "organization_id",
    search: ["notes", "booth_number"],
    orderBy: "t.festival_year DESC, t.booth_type, lower(org.name), t.id",
    boardField: "status",
    fields: [
      {
        name: "organization_id",
        label: "Vendor",
        type: "organization",
        required: true,
        list: true,
      },
      year(),
      {
        name: "booth_type",
        label: "Booth type",
        type: "select",
        options: BOOTH_TYPES,
        list: true,
        filter: true,
        defaultValue: "boutique",
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: BOOTH_STATUSES,
        list: true,
        filter: true,
        defaultValue: "applied",
      },
      { name: "booth_number", label: "Booth number", type: "text", list: true },
      { name: "booth_size", label: "Booth size", type: "text", hint: "e.g. 10' × 10'" },
      { name: "fee_cents", label: "Booth fee", type: "money", list: true },
      { name: "fee_paid", label: "Fee paid", type: "bool", list: true },
      { name: "sellers_permit", label: "CA seller's permit seen", type: "bool" },
      { name: "health_permit", label: "County health permit (food)", type: "bool" },
      { name: "fire_permit", label: "LAFD permit (cooking)", type: "bool" },
      { name: "insurance", label: "Insurance certificate", type: "bool" },
      notes,
      source,
    ],
  },
  grants: {
    key: "grants",
    table: "grants",
    singular: "Funding opportunity",
    plural: "Grants and funding",
    description:
      "Grants, public funds, in-kind programs and nonprofit perks — what each pays, when it is due, and where the application stands.",
    titleField: "name",
    search: ["name", "eligibility", "notes", "timing_note"],
    orderBy: "t.deadline NULLS LAST, lower(t.name)",
    boardField: "status",
    fields: [
      { name: "name", label: "Program", type: "text", required: true, list: true },
      { name: "funder_id", label: "Funder", type: "organization", list: true },
      {
        name: "kind",
        label: "Kind",
        type: "select",
        options: GRANT_KINDS,
        filter: true,
        defaultValue: "grant",
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: GRANT_STATUSES,
        list: true,
        filter: true,
        defaultValue: "researching",
      },
      { ...year(false), label: "Festival it would fund" },
      { name: "amount_cents", label: "Up to", type: "money", list: true },
      { name: "opens_on", label: "Opens", type: "date" },
      { name: "deadline", label: "Deadline", type: "date", list: true },
      {
        name: "timing_note",
        label: "Timing",
        type: "text",
        list: true,
        hint: "Use when the exact date is not published yet, e.g. “~May 2027, based on prior cycles”.",
      },
      { name: "match_required", label: "Match required", type: "text" },
      { name: "eligibility", label: "Eligibility", type: "textarea" },
      { name: "url", label: "Link", type: "url" },
      { name: "owner", label: "Who is writing it", type: "text" },
      { name: "next_step", label: "Next step", type: "text" },
      notes,
      source,
      ...grantMoneyFields,
    ],
  },
  tasks: {
    key: "tasks",
    table: "tasks",
    singular: "Task",
    plural: "Tasks",
    description: "The to-do list for the board and committee.",
    titleField: "title",
    search: ["title", "notes", "owner"],
    orderBy: "(t.status = 'done'), t.due_on NULLS LAST, t.id",
    boardField: "status",
    fields: [
      { name: "title", label: "Task", type: "text", required: true, list: true },
      {
        name: "area",
        label: "Area",
        type: "select",
        options: TASK_AREAS,
        list: true,
        filter: true,
        defaultValue: "general",
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: TASK_STATUSES,
        list: true,
        filter: true,
        defaultValue: "todo",
      },
      { name: "due_on", label: "Due", type: "date", list: true },
      { name: "owner", label: "Owner", type: "text", list: true },
      { name: "organization_id", label: "Related organization", type: "organization" },
      notes,
    ],
  },
  activities: {
    key: "activities",
    table: "activities",
    singular: "Activity",
    plural: "Activity log",
    description: "Calls, emails, meetings and notes, so the next board member knows what was said.",
    titleField: "summary",
    search: ["summary", "author"],
    orderBy: "t.occurred_on DESC, t.id DESC",
    fields: [
      {
        name: "organization_id",
        label: "Organization",
        type: "organization",
        required: true,
        list: true,
      },
      {
        name: "kind",
        label: "Kind",
        type: "select",
        options: ACTIVITY_KINDS,
        list: true,
        filter: true,
        defaultValue: "note",
      },
      { name: "occurred_on", label: "Date", type: "date", list: true },
      { name: "summary", label: "What happened", type: "textarea", required: true, list: true },
      { name: "author", label: "Logged by", type: "text", list: true },
    ],
  },
  submissions: {
    key: "submissions",
    table: "submissions",
    singular: "Website submission",
    plural: "Website inbox",
    description:
      "Applications sent through the festival website's forms. Review them here and add the good ones to the CRM in one click.",
    titleField: "name",
    search: ["name", "email", "organization"],
    orderBy: "t.created_at DESC",
    noCreate: true,
    fields: [
      {
        name: "form",
        label: "Form",
        type: "select",
        options: SUBMISSION_FORMS,
        list: true,
        filter: true,
        readOnly: true,
      },
      { name: "name", label: "Name", type: "text", list: true, readOnly: true },
      { name: "organization", label: "Organization", type: "text", list: true, readOnly: true },
      { name: "email", label: "Email", type: "email", list: true, readOnly: true },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: SUBMISSION_STATUSES,
        list: true,
        filter: true,
        defaultValue: "new",
      },
      { name: "organization_id", label: "Linked organization", type: "organization" },
      notes,
    ],
  },
  answers: {
    key: "answers",
    table: "answers",
    singular: "Answer",
    plural: "Grant answer bank",
    description:
      "Reusable, fact-checked answers for grant and sponsor applications: who the festival is, what it does, who it serves. Copy them into an application, then tailor. Every fact needs a source.",
    titleField: "title",
    search: ["title", "body", "notes"],
    orderBy: "t.category, lower(t.title)",
    fields: [
      { name: "title", label: "Question or prompt", type: "text", required: true, list: true },
      {
        name: "category",
        label: "Category",
        type: "select",
        options: ANSWER_CATEGORIES,
        list: true,
        filter: true,
        defaultValue: "organization",
      },
      { name: "body", label: "Answer", type: "textarea", required: true },
      notes,
      source,
    ],
  },
  ...peopleEntities,
  ...moneyEntities,
};

export const entityOrder: readonly EntityKey[] = [
  "organizations",
  "contacts",
  "sponsorships",
  "booths",
  "grants",
  "tasks",
  "activities",
  "answers",
  "submissions",
  "budget",
];

export function getEntity(key: string): EntityDef | null {
  return Object.hasOwn(entities, key) ? entities[key as EntityKey] : null;
}

export function optionLabel(field: FieldDef, value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  return field.options?.find((option) => option.value === value)?.label ?? String(value);
}
