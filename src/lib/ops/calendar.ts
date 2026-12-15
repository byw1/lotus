/**
 * A private iCalendar (ICS) feed of the dates the board works to: grant
 * deadlines and opening dates, open tasks with a due date, and sponsor next
 * steps. Calendar apps subscribe to `/feeds/calendar/<CALENDAR_FEED_TOKEN>`
 * and poll it; see src/app/feeds/calendar/[token]/route.ts.
 *
 * All events are all-day, because every date in the database is a plain
 * `YYYY-MM-DD` with no time attached.
 */

import type { Db } from "../db";
import { addDays, isDate, localDate } from "./dates";

const CLOSED_GRANT_STATUSES = ["declined", "not-eligible"];
const CLOSED_SPONSOR_STAGES = ["declined", "past", "paid"];

/** How far back the feed reaches, so last month's deadlines stay visible. */
export const LOOKBACK_DAYS = 90;

export type CalendarEvent = {
  uid: string;
  date: string;
  summary: string;
  description?: string;
  url?: string;
};

/** Escape TEXT per RFC 5545 §3.3.11. */
export function icsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Fold lines longer than 75 octets (RFC 5545 §3.1), without splitting a character. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const width = encoder.encode(char).length;
    const limit = parts.length ? 74 : 75; // continuation lines start with a space
    if (size + width > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += width;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

const compact = (date: string) => date.replace(/-/g, "");

function stamp(at: Date): string {
  return `${at.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
}

export function renderCalendar(events: CalendarEvent[], now: Date = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Los Angeles Lotus Festival//Operations//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Lotus Festival deadlines",
    "X-WR-CALDESC:Grant deadlines\\, due tasks and sponsor follow-ups",
    "X-PUBLISHED-TTL:PT6H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
  ];
  const dtstamp = stamp(now);
  for (const event of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${compact(event.date)}`,
      `DTEND;VALUE=DATE:${compact(addDays(event.date, 1))}`,
      `SUMMARY:${icsText(event.summary)}`,
      "TRANSP:TRANSPARENT",
    );
    if (event.description) lines.push(`DESCRIPTION:${icsText(event.description)}`);
    if (event.url) lines.push(`URL:${event.url}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}

const detail = (pairs: [string, unknown][]) =>
  pairs
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");

const placeholders = (values: unknown[], from: number) =>
  values.map((_, i) => `$${i + from}`).join(", ");

/** Everything dated from LOOKBACK_DAYS ago onwards. Three queries. */
export async function calendarEvents(
  db: Db,
  { origin, now = new Date() }: { origin?: string; now?: Date } = {},
): Promise<CalendarEvent[]> {
  const since = addDays(localDate(now), -LOOKBACK_DAYS);
  const link = (path: string) => (origin ? `${origin.replace(/\/$/, "")}${path}` : undefined);
  const events: CalendarEvent[] = [];

  const grants = await db.query<{
    id: number;
    name: string;
    status: string;
    deadline: string | null;
    opens_on: string | null;
    owner: string | null;
    next_step: string | null;
    url: string | null;
  }>(
    `SELECT id, name, status, deadline, opens_on, owner, next_step, url FROM grants
     WHERE status NOT IN (${placeholders(CLOSED_GRANT_STATUSES, 2)})
       AND (deadline >= $1 OR opens_on >= $1)
     ORDER BY id`,
    [since, ...CLOSED_GRANT_STATUSES],
  );
  for (const grant of grants) {
    const description = detail([
      ["Status", grant.status],
      ["Owner", grant.owner],
      ["Next step", grant.next_step],
      ["Funder page", grant.url],
    ]);
    if (isDate(grant.deadline) && grant.deadline >= since) {
      events.push({
        uid: `grant-${grant.id}-deadline@lotus-festival`,
        date: grant.deadline,
        summary: `Grant deadline: ${grant.name}`,
        description,
        url: link(`/admin/grants/${grant.id}`),
      });
    }
    if (isDate(grant.opens_on) && grant.opens_on >= since) {
      events.push({
        uid: `grant-${grant.id}-opens@lotus-festival`,
        date: grant.opens_on,
        summary: `Grant opens: ${grant.name}`,
        description,
        url: link(`/admin/grants/${grant.id}`),
      });
    }
  }

  const tasks = await db.query<{
    id: number;
    title: string;
    due_on: string;
    owner: string | null;
    area: string;
    notes: string | null;
  }>(
    `SELECT id, title, due_on, owner, area, notes FROM tasks
     WHERE status <> 'done' AND due_on >= $1 ORDER BY id`,
    [since],
  );
  for (const task of tasks) {
    if (!isDate(task.due_on)) continue;
    events.push({
      uid: `task-${task.id}@lotus-festival`,
      date: task.due_on,
      summary: `Due: ${task.title}`,
      description: detail([
        ["Area", task.area],
        ["Owner", task.owner],
        ["Notes", task.notes],
      ]),
      url: link(`/admin/tasks/${task.id}`),
    });
  }

  const steps = await db.query<{
    id: number;
    organization: string;
    next_step: string | null;
    next_step_due: string;
    owner: string | null;
    stage: string;
  }>(
    `SELECT s.id, o.name AS organization, s.next_step, s.next_step_due, s.owner, s.stage
     FROM sponsorships s JOIN organizations o ON o.id = s.organization_id
     WHERE s.next_step_due >= $1
       AND s.stage NOT IN (${placeholders(CLOSED_SPONSOR_STAGES, 2)})
     ORDER BY s.id`,
    [since, ...CLOSED_SPONSOR_STAGES],
  );
  for (const step of steps) {
    if (!isDate(step.next_step_due)) continue;
    events.push({
      uid: `sponsorship-${step.id}-next@lotus-festival`,
      date: step.next_step_due,
      summary: `Sponsor follow-up: ${step.organization}`,
      description: detail([
        ["Next step", step.next_step],
        ["Stage", step.stage],
        ["Owner", step.owner],
      ]),
      url: link(`/admin/sponsorships/${step.id}`),
    });
  }

  return events.sort((a, b) => a.date.localeCompare(b.date) || a.uid.localeCompare(b.uid));
}

/** Constant-time comparison, so the token cannot be guessed a character at a time. */
export function tokenMatches(given: string, expected: string | undefined): boolean {
  if (!expected || expected.length < 24) return false; // unset or too weak: feed is off
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i += 1) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}
