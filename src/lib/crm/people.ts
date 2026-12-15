import { NOW, type Db, type Row } from "@/lib/db";

import { entities } from "./entities";
import { clockLabel, hhmm, STAGES, FESTIVAL_DAYS, TIMES } from "./entities-people";
import { createRecord, updateRecord } from "./repo";

/**
 * Reads and writes for performers, dragon boat teams, volunteers and the
 * festival day. Every function takes the `Db`, like `repo.ts`, so the tests
 * run them against an in-memory SQLite. Pure helpers (overlaps, run sheets,
 * race times) take plain rows and are tested without a database.
 *
 * D1 allows 50 queries per request on the free plan; every page-level read
 * here is a handful of queries, never one per row.
 */

/* ------------------------------------------------------------------ */
/* Shared helpers                                                       */
/* ------------------------------------------------------------------ */

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function isDay(value: string): boolean {
  return FESTIVAL_DAYS.some((day) => day.value === value);
}
export function isStage(value: string): boolean {
  return STAGES.some((stage) => stage.value === value);
}
export function isTime(value: string): boolean {
  return TIMES.some((time) => time.value === value);
}

/** "13:30" → 810. */
export function toMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/* ------------------------------------------------------------------ */
/* Website forms → records                                              */
/* ------------------------------------------------------------------ */

/**
 * Called when the website stores a submission. Performer, dragon boat and
 * volunteer applications also become a performer, team or volunteer record
 * for `year`, so the committee works from them directly. Other forms are left
 * to the website inbox.
 */
export async function recordPeopleSubmission(
  db: Db,
  form: string,
  payload: Record<string, unknown>,
  submissionId: number,
  year: number,
): Promise<void> {
  const source = `Website ${form} form, submission #${submissionId}`;
  if (form === "performer") {
    const minutes = Number(payload.durationMinutes);
    await db.query(
      `INSERT INTO performers (name, festival_year, performance_type, cultural_heritage, description,
         contact_name, email, phone, group_size, set_minutes, available_days, equipment, video_url,
         website, submission_id, source, microphones, pronunciation)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
      [
        str(payload.organization) ?? str(payload.contactName) ?? `Performer ${submissionId}`,
        year,
        str(payload.performanceType) ?? "other",
        str(payload.culturalHeritage),
        str(payload.description),
        str(payload.contactName),
        str(payload.email),
        str(payload.phone),
        Number(payload.groupSize) || null,
        minutes >= 5 && minutes <= 30 ? minutes : 15,
        Array.isArray(payload.availability) ? payload.availability.join(", ") : null,
        str(payload.technicalNeeds),
        str(payload.videoUrl),
        str(payload.website),
        submissionId,
        source,
        /^[0-6]$/.test(String(payload.microphones ?? "")) ? Number(payload.microphones) : null,
        str(payload.pronunciation),
      ],
    );
  } else if (form === "dragon-boat" || form === "dragonBoat") {
    // A second application under the same team name is a duplicate, not an error.
    await db.query(
      `INSERT INTO dragon_teams (name, festival_year, category, preferred_day, captain_name,
         captain_email, captain_phone, notes, submission_id, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (festival_year, lower(name)) DO NOTHING`,
      [
        str(payload.organization) ?? `Team ${submissionId}`,
        year,
        str(payload.category) ?? "community",
        str(payload.preferredDay) ?? "either",
        str(payload.contactName),
        str(payload.email),
        str(payload.phone),
        str(payload.message),
        submissionId,
        source,
      ],
    );
  } else if (form === "volunteer") {
    const preferences = [
      Array.isArray(payload.shifts) ? `Shifts: ${payload.shifts.join(", ")}` : null,
      Array.isArray(payload.interests) && payload.interests.length
        ? `Interests: ${payload.interests.join(", ")}`
        : null,
      payload.groupSize ? `Group of ${payload.groupSize}` : null,
      str(payload.message),
    ]
      .filter(Boolean)
      .join("\n");
    await upsertVolunteer(db, year, {
      name: str(payload.contactName) ?? str(payload.email) ?? `Volunteer ${submissionId}`,
      email: str(payload.email),
      phone: str(payload.phone),
      organization: str(payload.organization),
      under18: payload.hasMinors === true,
      preferences,
      submissionId,
      source,
    });
  }
}

/* ------------------------------------------------------------------ */
/* Performers and the stage schedule                                    */
/* ------------------------------------------------------------------ */

export const PERFORMER_DECISIONS = ["accepted", "declined", "waitlisted", "reviewing"] as const;

/**
 * Accept, decline, waitlist or review an act. Goes through `repo.ts` so it
 * shows in Recent changes and can be undone. A declined act comes off the
 * schedule (slots are not in the change history).
 */
export async function setPerformerStatus(
  db: Db,
  id: number,
  status: string,
  author?: string | null,
): Promise<boolean> {
  if (!(PERFORMER_DECISIONS as readonly string[]).includes(status)) return false;
  await updateRecord(db, entities.performers, id, { status }, author);
  if (status === "declined") {
    await db.query("DELETE FROM performance_slots WHERE performer_id = $1", [id]);
  }
  return true;
}

export type Slot = {
  id: number;
  performer_id: number;
  performer_name: string;
  day: string;
  stage: string;
  starts_at: string;
  minutes: number;
  notes: string | null;
  set_minutes?: number;
  equipment?: string | null;
  microphones?: number | null;
  pronunciation?: string | null;
  intro_text?: string | null;
  contact_name?: string | null;
  phone?: string | null;
  indemnity_signed?: number;
};

export async function listSlots(db: Db, year: number): Promise<Slot[]> {
  const rows = await db.query(
    `SELECT s.*, p.name AS performer_name, p.set_minutes, p.equipment, p.microphones,
            p.pronunciation, p.intro_text, p.contact_name, p.phone, p.indemnity_signed
     FROM performance_slots s JOIN performers p ON p.id = s.performer_id
     WHERE s.festival_year = $1
     ORDER BY s.day DESC, s.stage, s.starts_at`,
    [year],
  );
  return rows.map((row) => ({ ...row, minutes: Number(row.minutes) }) as unknown as Slot);
}

export function slotEnd(slot: Pick<Slot, "starts_at" | "minutes">): string {
  return hhmm(toMinutes(slot.starts_at) + slot.minutes);
}

export type Conflict = { a: Slot; b: Slot; reason: string };

/**
 * Two acts on one stage at once, or one act on two stages at once. Sorted
 * input is not required.
 */
export function findConflicts(slots: Slot[]): Conflict[] {
  const conflicts: Conflict[] = [];
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i];
      const b = slots[j];
      if (a.day !== b.day) continue;
      const overlap =
        toMinutes(a.starts_at) < toMinutes(b.starts_at) + b.minutes &&
        toMinutes(b.starts_at) < toMinutes(a.starts_at) + a.minutes;
      if (!overlap) continue;
      if (a.stage === b.stage) conflicts.push({ a, b, reason: "overlap on the same stage" });
      else if (a.performer_id === b.performer_id)
        conflicts.push({ a, b, reason: "same act on two stages at once" });
    }
  }
  return conflicts;
}

export type SlotInput = {
  performerId: number;
  day: string;
  stage: string;
  startsAt: string;
  minutes?: number;
  notes?: string | null;
};

/**
 * Put an accepted act on a stage. The slot length defaults to the act's set
 * length plus nothing: changeover time is the committee's to add by starting
 * the next act later. Returns an error message, or null when it was added.
 */
export async function addSlot(db: Db, year: number, input: SlotInput): Promise<string | null> {
  if (!isDay(input.day)) return "Choose a day.";
  if (!isStage(input.stage)) return "Choose a stage.";
  if (!isTime(input.startsAt)) return "Choose a start time.";
  const [performer] = await db.query<{ status: string; set_minutes: number }>(
    "SELECT status, set_minutes FROM performers WHERE id = $1 AND festival_year = $2",
    [input.performerId, year],
  );
  if (!performer) return "Choose an act.";
  if (performer.status !== "accepted") return "Only accepted acts can be scheduled.";
  const minutes = input.minutes ?? Number(performer.set_minutes);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 30)
    return "A set runs from 5 to 30 minutes.";
  if (toMinutes(input.startsAt) + minutes > 22 * 60) return "That set would run past 10 pm.";
  await db.query(
    `INSERT INTO performance_slots (performer_id, festival_year, day, stage, starts_at, minutes, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [input.performerId, year, input.day, input.stage, input.startsAt, minutes, input.notes ?? null],
  );
  return null;
}

export async function removeSlot(db: Db, id: number): Promise<void> {
  await db.query("DELETE FROM performance_slots WHERE id = $1", [id]);
}

/** Slots grouped day → stage, in running order, for the schedule and run sheet. */
export function groupSlots(slots: Slot[]): { day: string; stage: string; slots: Slot[] }[] {
  const groups: { day: string; stage: string; slots: Slot[] }[] = [];
  for (const day of FESTIVAL_DAYS) {
    for (const stage of STAGES) {
      const here = slots
        .filter((slot) => slot.day === day.value && slot.stage === stage.value)
        .sort((a, b) => toMinutes(a.starts_at) - toMinutes(b.starts_at));
      if (here.length) groups.push({ day: day.value, stage: stage.value, slots: here });
    }
  }
  return groups;
}

/** Minutes of gap before each slot (negative = overlap), for the run sheet. */
export function gapsBefore(slots: Slot[]): number[] {
  return slots.map((slot, index) =>
    index === 0
      ? 0
      : toMinutes(slot.starts_at) -
        (toMinutes(slots[index - 1].starts_at) + slots[index - 1].minutes),
  );
}

/** The slot playing at `now` ("HH:MM") and the one after it, per stage. */
export function nowAndNext(
  slots: Slot[],
  day: string,
  now: string,
): { stage: string; current: Slot | null; next: Slot | null }[] {
  const minute = toMinutes(now);
  return STAGES.map((stage) => {
    const here =
      groupSlots(slots).find((g) => g.day === day && g.stage === stage.value)?.slots ?? [];
    const current =
      here.find(
        (slot) =>
          toMinutes(slot.starts_at) <= minute && minute < toMinutes(slot.starts_at) + slot.minutes,
      ) ?? null;
    const next = here.find((slot) => toMinutes(slot.starts_at) > minute) ?? null;
    return { stage: stage.value, current, next };
  });
}

export { clockLabel };

/* ------------------------------------------------------------------ */
/* Dragon boats                                                         */
/* ------------------------------------------------------------------ */

export const CREW_SIZE = 8;

export type TeamSummary = Row & {
  id: number;
  name: string;
  crew: number;
  waivers: number;
  has_drummer: number;
  has_steersman: number;
};

export async function teamSummaries(db: Db, year: number): Promise<TeamSummary[]> {
  const rows = await db.query(
    `SELECT t.*,
       (SELECT count(*) FROM dragon_crew c WHERE c.team_id = t.id AND c.role <> 'alternate') AS crew,
       (SELECT count(*) FROM dragon_crew c WHERE c.team_id = t.id AND c.waiver_signed = 1) AS waivers,
       (SELECT count(*) FROM dragon_crew c WHERE c.team_id = t.id) AS everyone,
       (SELECT count(*) FROM dragon_crew c WHERE c.team_id = t.id AND c.role = 'drummer') AS has_drummer,
       (SELECT count(*) FROM dragon_crew c WHERE c.team_id = t.id AND c.role = 'steersman') AS has_steersman
     FROM dragon_teams t WHERE t.festival_year = $1 ORDER BY lower(t.name)`,
    [year],
  );
  return rows.map((row) => ({
    ...row,
    crew: Number(row.crew),
    waivers: Number(row.waivers),
    everyone: Number(row.everyone),
    has_drummer: Number(row.has_drummer),
    has_steersman: Number(row.has_steersman),
  })) as unknown as TeamSummary[];
}

/** What a team still needs before it can race. Empty means ready. */
export function teamGaps(team: {
  crew: number;
  waivers: number;
  everyone?: number;
  has_drummer: number;
  has_steersman: number;
}): string[] {
  const gaps: string[] = [];
  if (team.crew < CREW_SIZE) gaps.push(`${CREW_SIZE - team.crew} more crew`);
  if (!team.has_drummer) gaps.push("a drummer");
  if (!team.has_steersman) gaps.push("a steersman");
  const everyone = team.everyone ?? team.crew;
  if (team.waivers < everyone) gaps.push(`${everyone - team.waivers} waivers`);
  return gaps;
}

export async function addCrew(
  db: Db,
  teamId: number,
  name: string,
  role: string,
  waiver: boolean,
): Promise<string | null> {
  const clean = name.trim();
  if (!clean || clean.length > 120) return "Enter a name.";
  if (!["drummer", "paddler", "steersman", "alternate"].includes(role)) return "Choose a role.";
  await db.query(
    "INSERT INTO dragon_crew (team_id, name, role, waiver_signed) VALUES ($1, $2, $3, $4)",
    [teamId, clean, role, waiver ? 1 : 0],
  );
  return null;
}

export async function setWaiver(db: Db, crewId: number, signed: boolean): Promise<void> {
  await db.query(`UPDATE dragon_crew SET waiver_signed = $1, updated_at = ${NOW} WHERE id = $2`, [
    signed ? 1 : 0,
    crewId,
  ]);
}

export async function removeCrew(db: Db, crewId: number): Promise<void> {
  await db.query("DELETE FROM dragon_crew WHERE id = $1", [crewId]);
}

/** "1:02.35", "62.35" or "62" → 62350 ms. Null for blank, NaN for junk. */
export function parseRaceTime(input: string): number | null {
  const text = input.trim();
  if (!text) return null;
  const match = /^(?:(\d{1,2}):)?(\d{1,3})(?:\.(\d{1,3}))?$/.exec(text);
  if (!match) return Number.NaN;
  const minutes = Number(match[1] ?? 0);
  const seconds = Number(match[2]);
  if (match[1] !== undefined && seconds >= 60) return Number.NaN;
  const fraction = Number((match[3] ?? "0").padEnd(3, "0"));
  return (minutes * 60 + seconds) * 1000 + fraction;
}

export function formatRaceTime(ms: unknown): string {
  if (ms === null || ms === undefined || ms === "") return "";
  const value = Number(ms);
  const minutes = Math.floor(value / 60000);
  const seconds = ((value % 60000) / 1000).toFixed(2).padStart(5, "0");
  return minutes ? `${minutes}:${seconds}` : `${Number(seconds).toFixed(2)}`;
}

export type Heat = Row & {
  id: number;
  day: string;
  round: string;
  heat_number: number;
  starts_at: string | null;
  red_team_id: number | null;
  black_team_id: number | null;
  red_name: string | null;
  black_name: string | null;
  red_ms: number | null;
  black_ms: number | null;
};

export async function listHeats(db: Db, year: number): Promise<Heat[]> {
  return db.query<Heat>(
    `SELECT h.*, r.name AS red_name, b.name AS black_name
     FROM dragon_heats h
     LEFT JOIN dragon_teams r ON r.id = h.red_team_id
     LEFT JOIN dragon_teams b ON b.id = h.black_team_id
     WHERE h.festival_year = $1 ORDER BY h.day DESC, h.heat_number`,
    [year],
  );
}

export async function addHeat(
  db: Db,
  year: number,
  input: {
    day: string;
    round: string;
    startsAt: string | null;
    red: number | null;
    black: number | null;
  },
): Promise<string | null> {
  if (!isDay(input.day)) return "Choose a day.";
  if (!["heat", "semi", "final"].includes(input.round)) return "Choose a round.";
  if (input.startsAt && !isTime(input.startsAt)) return "Choose a start time.";
  if (input.red && input.red === input.black) return "A team cannot race itself.";
  const [{ next }] = await db.query<{ next: number }>(
    "SELECT COALESCE(max(heat_number), 0) + 1 AS next FROM dragon_heats WHERE festival_year = $1 AND day = $2",
    [year, input.day],
  );
  await db.query(
    `INSERT INTO dragon_heats (festival_year, day, round, heat_number, starts_at, red_team_id, black_team_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [year, input.day, input.round, Number(next), input.startsAt, input.red, input.black],
  );
  return null;
}

export async function recordHeatResult(
  db: Db,
  heatId: number,
  redTime: string,
  blackTime: string,
): Promise<string | null> {
  const red = parseRaceTime(redTime);
  const black = parseRaceTime(blackTime);
  if (Number.isNaN(red) || Number.isNaN(black)) return "Enter times like 1:02.35 or 62.35.";
  await db.query(
    `UPDATE dragon_heats SET red_ms = $1, black_ms = $2, updated_at = ${NOW} WHERE id = $3`,
    [red, black, heatId],
  );
  return null;
}

export async function removeHeat(db: Db, heatId: number): Promise<void> {
  await db.query("DELETE FROM dragon_heats WHERE id = $1", [heatId]);
}

export function heatWinner(heat: Heat): "red" | "black" | null {
  if (heat.red_ms == null || heat.black_ms == null) return null;
  if (Number(heat.red_ms) === Number(heat.black_ms)) return null;
  return Number(heat.red_ms) < Number(heat.black_ms) ? "red" : "black";
}

export type Standing = { teamId: number; name: string; races: number; wins: number; best: number };

/** Every team that has raced, by best time. Ties in best time go to more wins. */
export function standings(heats: Heat[]): Standing[] {
  const table = new Map<number, Standing>();
  for (const heat of heats) {
    const winner = heatWinner(heat);
    for (const side of ["red", "black"] as const) {
      const teamId = heat[`${side}_team_id`];
      const ms = heat[`${side}_ms`];
      if (!teamId || ms == null) continue;
      const entry = table.get(teamId) ?? {
        teamId,
        name: String(heat[`${side}_name`] ?? `Team ${teamId}`),
        races: 0,
        wins: 0,
        best: Number.POSITIVE_INFINITY,
      };
      entry.races += 1;
      if (winner === side) entry.wins += 1;
      entry.best = Math.min(entry.best, Number(ms));
      table.set(teamId, entry);
    }
  }
  return [...table.values()].sort((a, b) => a.best - b.best || b.wins - a.wins);
}

/* ------------------------------------------------------------------ */
/* Volunteers                                                           */
/* ------------------------------------------------------------------ */

type VolunteerInput = {
  name: string;
  email: string | null;
  phone?: string | null;
  organization?: string | null;
  under18?: boolean;
  preferences?: string | null;
  submissionId?: number | null;
  source?: string | null;
};

/** Find a volunteer by email for this festival, or add them. Returns the id. */
export async function upsertVolunteer(
  db: Db,
  year: number,
  input: VolunteerInput,
): Promise<number> {
  if (input.email) {
    const [existing] = await db.query<{ id: number }>(
      "SELECT id FROM volunteers WHERE festival_year = $1 AND lower(email) = lower($2)",
      [year, input.email],
    );
    if (existing) {
      await db.query(
        `UPDATE volunteers SET phone = COALESCE(phone, $1), organization = COALESCE(organization, $2),
           preferences = COALESCE(preferences, $3), under_18 = max(under_18, $4), updated_at = ${NOW}
         WHERE id = $5`,
        [
          input.phone ?? null,
          input.organization ?? null,
          input.preferences || null,
          input.under18 ? 1 : 0,
          existing.id,
        ],
      );
      return Number(existing.id);
    }
  }
  const [row] = await db.query<{ id: number }>(
    `INSERT INTO volunteers (name, festival_year, email, phone, organization, under_18, preferences, submission_id, source)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      input.name,
      year,
      input.email ? input.email.toLowerCase() : null,
      input.phone ?? null,
      input.organization ?? null,
      input.under18 ? 1 : 0,
      input.preferences || null,
      input.submissionId ?? null,
      input.source ?? null,
    ],
  );
  return Number(row.id);
}

export type ShiftSummary = Row & {
  id: number;
  day: string;
  starts_at: string;
  ends_at: string;
  role: string;
  location: string | null;
  spots: number;
  taken: number;
  checked_in: number;
  public: number;
};

/** Shifts that still count someone: everyone not cancelled. */
const ACTIVE = "status IN ('signed-up', 'confirmed', 'checked-in')";

export async function shiftSummaries(
  db: Db,
  year: number,
  options: { publicOnly?: boolean } = {},
): Promise<ShiftSummary[]> {
  const rows = await db.query(
    `SELECT s.*,
       (SELECT count(*) FROM volunteer_signups v WHERE v.shift_id = s.id AND v.${ACTIVE}) AS taken,
       (SELECT count(*) FROM volunteer_signups v WHERE v.shift_id = s.id AND v.status = 'checked-in') AS checked_in
     FROM volunteer_shifts s WHERE s.festival_year = $1 ${options.publicOnly ? "AND s.public = 1" : ""}
     ORDER BY s.day DESC, s.starts_at, lower(s.role)`,
    [year],
  );
  return rows.map((row) => ({
    ...row,
    spots: Number(row.spots),
    taken: Number(row.taken),
    checked_in: Number(row.checked_in),
  })) as ShiftSummary[];
}

export type Signup = Row & {
  id: number;
  shift_id: number;
  volunteer_id: number;
  status: string;
  name: string;
  email: string | null;
  phone: string | null;
  under_18: number;
  guardian_form: number;
  checked_in_at: string | null;
  reminded_at: string | null;
};

export async function listSignups(db: Db, year: number): Promise<Signup[]> {
  return db.query<Signup>(
    `SELECT g.*, v.name, v.email, v.phone, v.under_18, v.guardian_form
     FROM volunteer_signups g
     JOIN volunteers v ON v.id = g.volunteer_id
     JOIN volunteer_shifts s ON s.id = g.shift_id
     WHERE s.festival_year = $1 AND g.status <> 'cancelled'
     ORDER BY lower(v.name)`,
    [year],
  );
}

export type SignupResult = { ok: true; volunteerId: number } | { ok: false; message: string };

/**
 * Sign someone up for a shift. Used by the public page (publicOnly) and by
 * the committee. Signing up twice for one shift is not an error.
 */
export async function signUpForShift(
  db: Db,
  shiftId: number,
  person: VolunteerInput,
  options: { publicOnly?: boolean } = {},
): Promise<SignupResult> {
  const [shift] = await db.query<{
    festival_year: number;
    spots: number;
    public: number;
    taken: number;
  }>(
    `SELECT s.festival_year, s.spots, s.public,
       (SELECT count(*) FROM volunteer_signups v WHERE v.shift_id = s.id AND v.${ACTIVE}) AS taken
     FROM volunteer_shifts s WHERE s.id = $1`,
    [shiftId],
  );
  if (!shift || (options.publicOnly && !Number(shift.public)))
    return { ok: false, message: "That shift is not open for sign-up." };
  const volunteerId = await upsertVolunteer(db, Number(shift.festival_year), person);
  const [already] = await db.query<{ id: number; status: string }>(
    "SELECT id, status FROM volunteer_signups WHERE shift_id = $1 AND volunteer_id = $2",
    [shiftId, volunteerId],
  );
  if (already && already.status !== "cancelled") return { ok: true, volunteerId };
  if (Number(shift.taken) >= Number(shift.spots))
    return { ok: false, message: "That shift is full. Please choose another." };
  if (already) {
    await db.query(
      `UPDATE volunteer_signups SET status = 'signed-up', updated_at = ${NOW} WHERE id = $1`,
      [already.id],
    );
  } else {
    await db.query("INSERT INTO volunteer_signups (shift_id, volunteer_id) VALUES ($1, $2)", [
      shiftId,
      volunteerId,
    ]);
  }
  return { ok: true, volunteerId };
}

export const SIGNUP_STATUSES = [
  "signed-up",
  "confirmed",
  "checked-in",
  "no-show",
  "cancelled",
] as const;

export async function setSignupStatus(db: Db, id: number, status: string): Promise<boolean> {
  if (!(SIGNUP_STATUSES as readonly string[]).includes(status)) return false;
  await db.query(
    `UPDATE volunteer_signups SET status = $1,
       checked_in_at = CASE WHEN $1 = 'checked-in' THEN COALESCE(checked_in_at, ${NOW}) ELSE checked_in_at END,
       updated_at = ${NOW} WHERE id = $2`,
    [status, id],
  );
  return true;
}

export type Reminder = {
  signupIds: number[];
  name: string;
  email: string;
  shifts: {
    role: string;
    day: string;
    starts_at: string;
    ends_at: string;
    location: string | null;
  }[];
};

/**
 * Who has not yet been reminded about their shifts on `day`: one reminder per
 * person, listing all of their shifts that day.
 */
export async function remindersDue(db: Db, year: number, day: string): Promise<Reminder[]> {
  const rows = await db.query<{
    id: number;
    name: string;
    email: string;
    role: string;
    day: string;
    starts_at: string;
    ends_at: string;
    location: string | null;
  }>(
    `SELECT g.id, v.name, v.email, s.role, s.day, s.starts_at, s.ends_at, s.location
     FROM volunteer_signups g
     JOIN volunteers v ON v.id = g.volunteer_id
     JOIN volunteer_shifts s ON s.id = g.shift_id
     WHERE s.festival_year = $1 AND s.day = $2 AND g.status IN ('signed-up', 'confirmed')
       AND g.reminded_at IS NULL AND v.email IS NOT NULL AND v.email <> ''
     ORDER BY lower(v.email), s.starts_at`,
    [year, day],
  );
  const byEmail = new Map<string, Reminder>();
  for (const row of rows) {
    const key = row.email.toLowerCase();
    const entry = byEmail.get(key) ?? { signupIds: [], name: row.name, email: key, shifts: [] };
    entry.signupIds.push(Number(row.id));
    entry.shifts.push({
      role: row.role,
      day: row.day,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      location: row.location,
    });
    byEmail.set(key, entry);
  }
  return [...byEmail.values()];
}

export async function markReminded(db: Db, signupIds: number[]): Promise<void> {
  if (!signupIds.length) return;
  await db.batch(
    signupIds.map((id) => ({
      text: `UPDATE volunteer_signups SET reminded_at = ${NOW}, updated_at = ${NOW} WHERE id = $1`,
      params: [id],
    })),
  );
}

export function reminderText(reminder: Reminder, festivalName: string, contact: string): string {
  const lines = reminder.shifts.map(
    (shift) =>
      `- ${shift.role}, ${shift.day[0].toUpperCase()}${shift.day.slice(1)} ${clockLabel(shift.starts_at)} to ${clockLabel(shift.ends_at)}${shift.location ? `, at ${shift.location}` : ""}`,
  );
  return [
    `Hello ${reminder.name},`,
    "",
    `Thank you for volunteering at the ${festivalName}. This is a reminder of your shift${reminder.shifts.length > 1 ? "s" : ""}:`,
    "",
    ...lines,
    "",
    "Please check in with the volunteer table when you arrive. Bring water, sunscreen and comfortable shoes.",
    "",
    `If you can no longer make it, please reply to this email or write to ${contact} so we can find cover.`,
    "",
    "Thank you,",
    "The Lotus Festival volunteer team",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Festival day                                                         */
/* ------------------------------------------------------------------ */

export type DayBooth = Row & {
  id: number;
  organization_name: string;
  booth_type: string;
  booth_number: string | null;
  status: string;
  checked_in_at: string | null;
};

/** Booths that should be on site: approved or confirmed for the year. */
export async function dayBooths(db: Db, year: number): Promise<DayBooth[]> {
  return db.query<DayBooth>(
    `SELECT b.id, b.booth_type, b.booth_number, b.status, b.fee_paid, b.sellers_permit,
            b.health_permit, b.fire_permit, b.insurance, org.name AS organization_name,
            c.checked_in_at, c.checked_in_by
     FROM booths b JOIN organizations org ON org.id = b.organization_id
     LEFT JOIN booth_checkins c ON c.booth_id = b.id
     WHERE b.festival_year = $1 AND b.status IN ('approved', 'confirmed')
     ORDER BY (c.checked_in_at IS NOT NULL), b.booth_number NULLS LAST, lower(org.name)`,
    [year],
  );
}

export async function checkInBooth(db: Db, boothId: number, by: string): Promise<void> {
  await db.query(
    "INSERT INTO booth_checkins (booth_id, checked_in_by) VALUES ($1, $2) ON CONFLICT (booth_id) DO NOTHING",
    [boothId, by],
  );
}

export async function undoBoothCheckIn(db: Db, boothId: number): Promise<void> {
  await db.query("DELETE FROM booth_checkins WHERE booth_id = $1", [boothId]);
}

export async function logIncident(
  db: Db,
  year: number,
  input: { kind: string; summary: string; location: string | null; reportedBy: string },
): Promise<string | null> {
  const summary = input.summary.trim();
  if (!summary) return "Say what happened.";
  if (summary.length > 4000) return "Keep it under 4,000 characters.";
  if (!["incident", "medical", "lost", "found", "facilities", "other"].includes(input.kind))
    return "Choose a kind.";
  await createRecord(
    db,
    entities.incidents,
    {
      festival_year: year,
      kind: input.kind,
      status: "open",
      summary,
      location: input.location?.trim() || null,
      reported_by: input.reportedBy,
    },
    input.reportedBy,
  );
  return null;
}

export async function resolveIncident(
  db: Db,
  id: number,
  resolution: string | null,
  author?: string | null,
): Promise<void> {
  const values: Record<string, unknown> = { status: "resolved" };
  if (resolution?.trim()) values.resolution = resolution.trim();
  await updateRecord(db, entities.incidents, id, values, author);
}

export async function openIncidents(db: Db, year: number): Promise<Row[]> {
  return db.query(
    `SELECT * FROM incidents WHERE festival_year = $1
     ORDER BY (status = 'resolved'), occurred_at DESC LIMIT 60`,
    [year],
  );
}

/** Festival-local clock. The festival is in Los Angeles whatever the server's zone. */
export function laNow(date = new Date()): { date: string; time: string; weekday: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      weekday: "long",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    weekday: String(parts.weekday).toLowerCase(),
  };
}
