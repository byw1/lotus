import type { EntityDef, FieldDef, Option } from "./entities";

/**
 * The people who make the festival weekend happen, and the weekend itself:
 * performers, dragon boat teams, volunteers and the day-of incident log.
 *
 * Registered in `entities.ts`, so each gets the generic list, edit, search and
 * CSV pages for free. The work that does not fit a form (accepting acts,
 * building the stage schedule, racing heats, checking people in) lives on the
 * pages under `/admin/program`, `/admin/dragon-boats`, `/admin/volunteer-shifts`
 * and `/admin/day-of`, backed by `people.ts`.
 *
 * Only type imports from `entities.ts`: it imports this file's values.
 */

export type PeopleEntityKey =
  "performers" | "dragon_teams" | "volunteer_shifts" | "volunteers" | "incidents";

const o = (...pairs: [string, string][]): Option[] =>
  pairs.map(([value, label]) => ({ value, label }));

export const FESTIVAL_DAYS = o(["saturday", "Saturday"], ["sunday", "Sunday"]);

/** Where acts perform. Add a stage here and it appears in the schedule builder. */
export const STAGES = o(["main", "Main stage"], ["children", "Children's stage"]);

/** Quarter hours from 7am to 10pm, the festival's working day. */
export const TIMES: Option[] = Array.from({ length: (22 - 7) * 4 + 1 }, (_, index) => {
  const minutes = 7 * 60 + index * 15;
  return { value: hhmm(minutes), label: clockLabel(hhmm(minutes)) };
});

export function hhmm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "13:30" → "1:30 pm". */
export function clockLabel(value: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return value;
  const h = Number(match[1]);
  const suffix = h >= 12 ? "pm" : "am";
  return `${((h + 11) % 12) + 1}:${match[2]} ${suffix}`;
}

/** The website form offers 5 to 30 minutes in fives; the committee can set the same. */
export const SET_LENGTHS = o(
  ["5", "5 minutes"],
  ["10", "10 minutes"],
  ["15", "15 minutes"],
  ["20", "20 minutes"],
  ["25", "25 minutes"],
  ["30", "30 minutes"],
);

export const PERFORMANCE_TYPES = o(
  ["dance", "Dance"],
  ["music", "Music"],
  ["song", "Song"],
  ["martial-arts", "Martial arts"],
  ["acrobatics", "Acrobatics"],
  ["other", "Other"],
);

export const PERFORMER_STATUSES = o(
  ["applied", "Applied"],
  ["reviewing", "Reviewing"],
  ["accepted", "Accepted"],
  ["waitlisted", "Waitlisted"],
  ["declined", "Declined"],
  ["withdrew", "Withdrew"],
);

export const MIC_COUNTS = o(
  ["0", "None"],
  ["1", "1"],
  ["2", "2"],
  ["3", "3"],
  ["4", "4"],
  ["5", "5"],
  ["6", "6 or more"],
);

/** The categories on the website's dragon boat form. */
export const DRAGON_CATEGORIES = o(
  ["community", "Community"],
  ["corporate", "Corporate"],
  ["government", "Government agency"],
  ["media", "Media"],
  ["elected", "Elected officials"],
  ["college", "College"],
);

export const DRAGON_STATUSES = o(
  ["applied", "Applied"],
  ["accepted", "Accepted"],
  ["ready", "Ready to race (crew and waivers in)"],
  ["declined", "Declined"],
  ["withdrew", "Withdrew"],
);

export const DRAGON_DAYS = o(["saturday", "Saturday"], ["sunday", "Sunday"], ["either", "Either"]);

/** Eight to a boat: one drummer, six paddlers, one steersman, plus alternates. */
export const CREW_ROLES = o(
  ["drummer", "Drummer"],
  ["paddler", "Paddler"],
  ["steersman", "Steersman"],
  ["alternate", "Alternate"],
);

export const HEAT_ROUNDS = o(["heat", "Heat"], ["semi", "Semi-final"], ["final", "Final"]);

export const INCIDENT_KINDS = o(
  ["incident", "Incident"],
  ["medical", "First aid / medical"],
  ["lost", "Lost item or person"],
  ["found", "Found item"],
  ["facilities", "Facilities (power, water, toilets)"],
  ["other", "Other"],
);

export const INCIDENT_STATUSES = o(["open", "Open"], ["resolved", "Resolved"]);

const notes: FieldDef = { name: "notes", label: "Notes", type: "textarea" };
const source: FieldDef = {
  name: "source",
  label: "Source",
  type: "textarea",
  hint: "Where this came from: the website form, an email, a conversation.",
};
const year: FieldDef = {
  name: "festival_year",
  label: "Festival year",
  type: "year",
  required: true,
  list: true,
  filter: true,
};

export const peopleEntities: Record<PeopleEntityKey, EntityDef> = {
  performers: {
    key: "performers",
    table: "performers",
    singular: "Performer",
    plural: "Performers",
    description:
      "Acts for the stages, one row per act per festival. Applications from the website's performer form land here. Accept or decline them, then schedule them on the Program page.",
    titleField: "name",
    search: ["name", "contact_name", "email", "description", "cultural_heritage", "notes"],
    orderBy: "t.festival_year DESC, t.status, lower(t.name)",
    boardField: "status",
    fields: [
      { name: "name", label: "Act or group", type: "text", required: true, list: true },
      year,
      {
        name: "status",
        label: "Status",
        type: "select",
        options: PERFORMER_STATUSES,
        list: true,
        filter: true,
        defaultValue: "applied",
      },
      {
        name: "performance_type",
        label: "Kind of act",
        type: "select",
        options: PERFORMANCE_TYPES,
        list: true,
        filter: true,
        defaultValue: "other",
      },
      {
        name: "set_minutes",
        label: "Set length",
        type: "select",
        options: SET_LENGTHS,
        list: true,
        defaultValue: "15",
      },
      { name: "cultural_heritage", label: "Cultural heritage", type: "text" },
      { name: "description", label: "About the act", type: "textarea" },
      { name: "contact_name", label: "Contact", type: "text", list: true },
      { name: "email", label: "Email", type: "email" },
      { name: "phone", label: "Phone", type: "tel" },
      { name: "organization_id", label: "Organization in the CRM", type: "organization" },
      { name: "group_size", label: "People in the group", type: "text" },
      { name: "available_days", label: "Days available", type: "text" },
      {
        name: "equipment",
        label: "Equipment and stage needs",
        type: "textarea",
        hint: "Sound files, instruments, chairs, power, space.",
      },
      { name: "microphones", label: "Microphones", type: "select", options: MIC_COUNTS },
      {
        name: "pronunciation",
        label: "How to say the names",
        type: "text",
        hint: "For the emcee, e.g. “Hālau Hula o Kawaimaka — HAH-lau HOO-lah oh kah-vai-MAH-kah”.",
      },
      {
        name: "intro_text",
        label: "Emcee introduction",
        type: "textarea",
        hint: "Two or three sentences the emcee reads before the act.",
      },
      { name: "video_url", label: "Video link", type: "url" },
      { name: "website", label: "Website", type: "url" },
      { name: "indemnity_signed", label: "Indemnity form signed", type: "bool", list: true },
      notes,
      source,
    ],
  },
  dragon_teams: {
    key: "dragon_teams",
    table: "dragon_teams",
    singular: "Dragon boat team",
    plural: "Dragon boat teams",
    description:
      "Crews for the races on Echo Park Lake. Add the eight-person crew and their waivers on the Dragon boats page.",
    titleField: "name",
    search: ["name", "captain_name", "captain_email", "notes"],
    orderBy: "t.festival_year DESC, lower(t.name)",
    boardField: "status",
    fields: [
      { name: "name", label: "Team", type: "text", required: true, list: true },
      year,
      {
        name: "category",
        label: "Category",
        type: "select",
        options: DRAGON_CATEGORIES,
        list: true,
        filter: true,
        defaultValue: "community",
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: DRAGON_STATUSES,
        list: true,
        filter: true,
        defaultValue: "applied",
      },
      {
        name: "preferred_day",
        label: "Preferred day",
        type: "select",
        options: DRAGON_DAYS,
        defaultValue: "either",
      },
      { name: "captain_name", label: "Captain", type: "text", list: true },
      { name: "captain_email", label: "Captain email", type: "email", list: true },
      { name: "captain_phone", label: "Captain phone", type: "tel" },
      { name: "organization_id", label: "Organization in the CRM", type: "organization" },
      { name: "fee_paid", label: "Entry fee paid", type: "bool", list: true },
      notes,
      source,
    ],
  },
  volunteer_shifts: {
    key: "volunteer_shifts",
    table: "volunteer_shifts",
    singular: "Volunteer shift",
    plural: "Volunteer shifts",
    description:
      "Jobs that need people, by day and time. Shifts marked public can be signed up for on the website.",
    titleField: "role",
    search: ["role", "location", "lead", "notes"],
    orderBy: "t.festival_year DESC, t.day DESC, t.starts_at, lower(t.role)",
    fields: [
      { name: "role", label: "Job", type: "text", required: true, list: true },
      year,
      {
        name: "day",
        label: "Day",
        type: "select",
        options: FESTIVAL_DAYS,
        required: true,
        list: true,
        filter: true,
      },
      {
        name: "starts_at",
        label: "Starts",
        type: "select",
        options: TIMES,
        required: true,
        list: true,
      },
      {
        name: "ends_at",
        label: "Ends",
        type: "select",
        options: TIMES,
        required: true,
        list: true,
      },
      { name: "location", label: "Where", type: "text", list: true },
      {
        name: "spots",
        label: "People needed",
        type: "select",
        options: o(
          ...Array.from({ length: 40 }, (_, i) => [`${i + 1}`, `${i + 1}`] as [string, string]),
        ),
        defaultValue: "5",
        list: true,
      },
      { name: "lead", label: "Shift lead", type: "text", list: true },
      { name: "public", label: "Open for sign-up on the website", type: "bool" },
      notes,
    ],
  },
  volunteers: {
    key: "volunteers",
    table: "volunteers",
    singular: "Volunteer",
    plural: "Volunteers",
    description:
      "People who offered to help. The website's volunteer form and shift sign-up add them here.",
    titleField: "name",
    search: ["name", "email", "organization", "notes"],
    orderBy: "t.festival_year DESC, lower(t.name)",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, list: true },
      year,
      { name: "email", label: "Email", type: "email", list: true },
      { name: "phone", label: "Phone", type: "tel", list: true },
      { name: "organization", label: "Group or school", type: "text", list: true },
      { name: "under_18", label: "Under 18", type: "bool", list: true },
      { name: "guardian_form", label: "Guardian signature received", type: "bool" },
      { name: "preferences", label: "Shifts and interests they offered", type: "textarea" },
      notes,
      source,
    ],
  },
  incidents: {
    key: "incidents",
    table: "incidents",
    singular: "Log entry",
    plural: "Incident and lost-and-found log",
    description:
      "Everything that happened on the day that someone may ask about later: incidents, first aid, lost and found.",
    titleField: "summary",
    search: ["summary", "location", "reported_by", "resolution"],
    orderBy: "(t.status = 'resolved'), t.occurred_at DESC",
    fields: [
      { name: "summary", label: "What happened", type: "textarea", required: true, list: true },
      year,
      {
        name: "kind",
        label: "Kind",
        type: "select",
        options: INCIDENT_KINDS,
        list: true,
        filter: true,
        defaultValue: "incident",
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: INCIDENT_STATUSES,
        list: true,
        filter: true,
        defaultValue: "open",
      },
      { name: "location", label: "Where", type: "text", list: true },
      { name: "reported_by", label: "Logged by", type: "text", list: true },
      { name: "occurred_at", label: "When", type: "text", readOnly: true, list: true },
      { name: "resolution", label: "How it was resolved", type: "textarea" },
    ],
  },
};

export const peopleEntityOrder: readonly PeopleEntityKey[] = [
  "performers",
  "dragon_teams",
  "volunteers",
  "volunteer_shifts",
  "incidents",
];
