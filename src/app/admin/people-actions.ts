"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { site } from "@/config/site";
import { requireRole, RoleError } from "@/lib/admin/session";
import {
  addCrew,
  addHeat,
  addSlot,
  checkInBooth,
  logIncident,
  markReminded,
  recordHeatResult,
  remindersDue,
  removeCrew,
  removeHeat,
  removeSlot,
  resolveIncident,
  setPerformerStatus,
  setSignupStatus,
  setWaiver,
  signUpForShift,
  undoBoothCheckIn,
} from "@/lib/crm/people";
import { getDb } from "@/lib/db";
import { sendVolunteerReminder } from "@/lib/volunteer-email";

/**
 * Writes for the performer, dragon boat, volunteer and day-of pages. Each
 * checks for the editor role itself, like `actions.ts`, and each finishes with a
 * redirect back to the page it came from, so every button works as a plain
 * HTML form with JavaScript off — useful on a phone in a park.
 */

async function db() {
  const database = await getDb();
  if (!database) throw new Error("The database is not configured.");
  return database;
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function id(formData: FormData, name = "id"): number {
  const value = Number(field(formData, name));
  if (!Number.isInteger(value) || value <= 0) throw new Error(`Bad ${name}`);
  return value;
}

function year(formData: FormData): number {
  const value = Number(field(formData, "year"));
  return Number.isInteger(value) && value >= 1972 && value <= 2100 ? value : site.year;
}

/** Back to the page that posted, with an optional message, never off /admin. */
function back(formData: FormData, message?: string): never {
  const to = field(formData, "returnTo");
  const base = to.startsWith("/admin") && !to.startsWith("//") ? to : "/admin";
  revalidatePath("/admin", "layout");
  if (!message) redirect(base);
  const url = new URL(base, "http://x");
  url.searchParams.set("message", message);
  redirect(`${url.pathname}${url.search}`);
}

/**
 * Every write here needs at least the editor role. A viewer is sent back to
 * the page with the reason rather than an error page.
 */
async function editor(formData: FormData): Promise<string> {
  try {
    return await requireRole("editor");
  } catch (error) {
    if (error instanceof RoleError) back(formData, error.message);
    throw error;
  }
}

/* Performers */

export async function decidePerformer(formData: FormData): Promise<void> {
  const author = await editor(formData);
  await setPerformerStatus(await db(), id(formData), field(formData, "status"), author);
  back(formData);
}

export async function scheduleAct(formData: FormData): Promise<void> {
  await editor(formData);
  const minutes = field(formData, "minutes");
  const error = await addSlot(await db(), year(formData), {
    performerId: Number(field(formData, "performer_id")),
    day: field(formData, "day"),
    stage: field(formData, "stage"),
    startsAt: field(formData, "starts_at"),
    minutes: minutes ? Number(minutes) : undefined,
    notes: field(formData, "notes") || null,
  });
  back(formData, error ?? undefined);
}

export async function unscheduleAct(formData: FormData): Promise<void> {
  await editor(formData);
  await removeSlot(await db(), id(formData));
  back(formData);
}

/* Dragon boats */

export async function addCrewMember(formData: FormData): Promise<void> {
  await editor(formData);
  const error = await addCrew(
    await db(),
    id(formData, "team_id"),
    field(formData, "name"),
    field(formData, "role"),
    formData.get("waiver") === "on",
  );
  back(formData, error ?? undefined);
}

export async function toggleWaiver(formData: FormData): Promise<void> {
  await editor(formData);
  await setWaiver(await db(), id(formData), field(formData, "signed") === "1");
  back(formData);
}

export async function removeCrewMember(formData: FormData): Promise<void> {
  await editor(formData);
  await removeCrew(await db(), id(formData));
  back(formData);
}

export async function createHeat(formData: FormData): Promise<void> {
  await editor(formData);
  const team = (name: string) => {
    const value = Number(field(formData, name));
    return Number.isInteger(value) && value > 0 ? value : null;
  };
  const error = await addHeat(await db(), year(formData), {
    day: field(formData, "day"),
    round: field(formData, "round") || "heat",
    startsAt: field(formData, "starts_at") || null,
    red: team("red_team_id"),
    black: team("black_team_id"),
  });
  back(formData, error ?? undefined);
}

export async function saveHeatResult(formData: FormData): Promise<void> {
  await editor(formData);
  const error = await recordHeatResult(
    await db(),
    id(formData),
    field(formData, "red_time"),
    field(formData, "black_time"),
  );
  back(formData, error ?? undefined);
}

export async function deleteHeat(formData: FormData): Promise<void> {
  await editor(formData);
  await removeHeat(await db(), id(formData));
  back(formData);
}

/* Volunteers */

export async function changeSignup(formData: FormData): Promise<void> {
  await editor(formData);
  await setSignupStatus(await db(), id(formData), field(formData, "status"));
  back(formData);
}

export async function addVolunteerToShift(formData: FormData): Promise<void> {
  const author = await editor(formData);
  const name = field(formData, "name");
  if (!name) back(formData, "Enter the volunteer's name.");
  const result = await signUpForShift(await db(), id(formData, "shift_id"), {
    name,
    email: field(formData, "email") || null,
    phone: field(formData, "phone") || null,
    source: `Added by ${author}`,
  });
  back(formData, result.ok ? undefined : result.message);
}

/**
 * Send the reminder emails for one festival day. The page shows who will get
 * one first; this only runs when the person ticks the confirmation box.
 */
export async function sendShiftReminders(formData: FormData): Promise<void> {
  await editor(formData);
  if (formData.get("confirm") !== "on") back(formData, "Tick the box to confirm the send.");
  const database = await db();
  const due = await remindersDue(database, year(formData), field(formData, "day"));
  // Each email is a subrequest, and the free plan allows 50 per request, so
  // a press sends at most 25 and the rest go on the next press.
  const batch = due.slice(0, 25);
  const done: number[] = [];
  let failed = 0;
  for (const reminder of batch) {
    const result = await sendVolunteerReminder(reminder);
    if (result.skipped)
      back(formData, "Email is not set up on this server (RESEND_API_KEY), so nothing was sent.");
    if (result.ok) done.push(...reminder.signupIds);
    else failed += 1;
  }
  await markReminded(database, done);
  const sent = batch.length - failed;
  const left = due.length - batch.length;
  back(
    formData,
    `Sent ${sent} reminder${sent === 1 ? "" : "s"}${failed ? `, ${failed} failed` : ""}${left ? `; ${left} still to send, press again` : ""}.`,
  );
}

/* Day of */

export async function checkInVendor(formData: FormData): Promise<void> {
  const admin = await editor(formData);
  if (field(formData, "undo") === "1") await undoBoothCheckIn(await db(), id(formData));
  else await checkInBooth(await db(), id(formData), admin);
  back(formData);
}

export async function addIncident(formData: FormData): Promise<void> {
  const admin = await editor(formData);
  const error = await logIncident(await db(), year(formData), {
    kind: field(formData, "kind"),
    summary: field(formData, "summary"),
    location: field(formData, "location") || null,
    reportedBy: admin,
  });
  back(formData, error ?? "Logged.");
}

export async function closeIncident(formData: FormData): Promise<void> {
  const author = await editor(formData);
  await resolveIncident(await db(), id(formData), field(formData, "resolution") || null, author);
  back(formData);
}
