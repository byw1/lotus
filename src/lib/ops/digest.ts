/**
 * The weekly board digest: what is due, what is overdue and what came in,
 * emailed on Monday mornings by the Worker's cron (src/lib/ops/scheduled.ts).
 *
 * Recipients come from the `DIGEST_TO` secret, which the board sets; nothing
 * here ever picks an address from the database. With `RESEND_API_KEY` or
 * `DIGEST_TO` unset the digest is built and logged, never sent.
 *
 * Sent through Resend's HTTP API with `fetch` rather than `lib/email.ts`,
 * because this also runs outside Next.js (from the Worker's `scheduled`
 * handler) and `lib/email.ts` is server-only.
 */

import type { Db } from "../db";
import { addDays, localDate, shortDate } from "./dates";

/** How far ahead the digest looks. */
export const GRANT_WINDOW_DAYS = 21;
export const TASK_WINDOW_DAYS = 7;

const OPEN_GRANT_STATUSES = ["researching", "planned", "drafting"];
const CLOSED_SPONSOR_STAGES = ["declined", "past", "paid"];

export type DigestItem = { date: string | null; title: string; detail?: string; path: string };

export type Digest = {
  today: string;
  grants: DigestItem[];
  overdueTasks: DigestItem[];
  upcomingTasks: DigestItem[];
  sponsorSteps: DigestItem[];
  submissions: { form: string; count: number }[];
};

const placeholders = (values: unknown[], from: number) =>
  values.map((_, i) => `$${i + from}`).join(", ");

const joinDetail = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(" · ") || undefined;

/** Five queries. */
export async function buildDigest(db: Db, now: Date = new Date()): Promise<Digest> {
  const today = localDate(now);

  const grants = await db.query<{
    id: number;
    name: string;
    deadline: string;
    status: string;
    owner: string | null;
  }>(
    `SELECT id, name, deadline, status, owner FROM grants
     WHERE deadline >= $1 AND deadline <= $2
       AND status IN (${placeholders(OPEN_GRANT_STATUSES, 3)})
     ORDER BY deadline, name`,
    [today, addDays(today, GRANT_WINDOW_DAYS), ...OPEN_GRANT_STATUSES],
  );

  const tasks = await db.query<{
    id: number;
    title: string;
    due_on: string;
    owner: string | null;
    status: string;
  }>(
    `SELECT id, title, due_on, owner, status FROM tasks
     WHERE status <> 'done' AND due_on IS NOT NULL AND due_on <> '' AND due_on <= $1
     ORDER BY due_on, title`,
    [addDays(today, TASK_WINDOW_DAYS)],
  );

  const steps = await db.query<{
    id: number;
    organization: string;
    next_step: string | null;
    next_step_due: string;
    owner: string | null;
  }>(
    `SELECT s.id, o.name AS organization, s.next_step, s.next_step_due, s.owner
     FROM sponsorships s JOIN organizations o ON o.id = s.organization_id
     WHERE s.next_step_due IS NOT NULL AND s.next_step_due <> '' AND s.next_step_due <= $1
       AND s.stage NOT IN (${placeholders(CLOSED_SPONSOR_STAGES, 2)})
     ORDER BY s.next_step_due, o.name`,
    [addDays(today, TASK_WINDOW_DAYS), ...CLOSED_SPONSOR_STAGES],
  );

  const submissions = await db.query<{ form: string; count: number }>(
    `SELECT form, COUNT(*) AS count FROM submissions
     WHERE status = 'new' GROUP BY form ORDER BY form`,
  );

  const task = (row: (typeof tasks)[number]): DigestItem => ({
    date: row.due_on,
    title: row.title,
    detail: joinDetail(row.owner, row.status === "doing" ? "in progress" : null),
    path: `/admin/tasks/${row.id}`,
  });

  return {
    today,
    grants: grants.map((row) => ({
      date: row.deadline,
      title: row.name,
      detail: joinDetail(row.status, row.owner),
      path: `/admin/grants/${row.id}`,
    })),
    overdueTasks: tasks.filter((row) => row.due_on < today).map(task),
    upcomingTasks: tasks.filter((row) => row.due_on >= today).map(task),
    sponsorSteps: steps.map((row) => ({
      date: row.next_step_due,
      title: row.organization,
      detail: joinDetail(row.next_step, row.owner),
      path: `/admin/sponsorships/${row.id}`,
    })),
    submissions: submissions.map((row) => ({ form: row.form, count: Number(row.count) })),
  };
}

export function isEmpty(digest: Digest): boolean {
  return (
    !digest.grants.length &&
    !digest.overdueTasks.length &&
    !digest.upcomingTasks.length &&
    !digest.sponsorSteps.length &&
    !digest.submissions.length
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type Section = { heading: string; items: DigestItem[]; empty: string };

function sections(digest: Digest): Section[] {
  return [
    {
      heading: `Grant deadlines in the next ${GRANT_WINDOW_DAYS} days`,
      items: digest.grants,
      empty: "None.",
    },
    { heading: "Overdue tasks", items: digest.overdueTasks, empty: "Nothing overdue." },
    {
      heading: `Tasks due in the next ${TASK_WINDOW_DAYS} days`,
      items: digest.upcomingTasks,
      empty: "None.",
    },
    {
      heading: "Sponsor follow-ups due",
      items: digest.sponsorSteps,
      empty: "None.",
    },
  ];
}

export function digestSubject(digest: Digest): string {
  const counts = [
    digest.grants.length &&
      `${digest.grants.length} grant deadline${digest.grants.length === 1 ? "" : "s"}`,
    digest.overdueTasks.length && `${digest.overdueTasks.length} overdue`,
  ].filter(Boolean);
  return `Lotus Festival week of ${shortDate(digest.today)}${counts.length ? `: ${counts.join(", ")}` : ""}`;
}

export function digestText(digest: Digest, origin: string): string {
  const base = origin.replace(/\/$/, "");
  const out = [`Lotus Festival board digest, ${shortDate(digest.today)}`, ""];
  for (const section of sections(digest)) {
    out.push(section.heading.toUpperCase());
    if (!section.items.length) out.push(`  ${section.empty}`);
    for (const item of section.items) {
      out.push(
        `  - ${item.date ? `${shortDate(item.date)}: ` : ""}${item.title}${item.detail ? ` (${item.detail})` : ""}`,
        `    ${base}${item.path}`,
      );
    }
    out.push("");
  }
  out.push("NEW WEBSITE APPLICATIONS WAITING");
  if (!digest.submissions.length) out.push("  None.");
  for (const row of digest.submissions) out.push(`  - ${row.form}: ${row.count}`);
  out.push("", `Open the back office: ${base}/admin`);
  return out.join("\n");
}

export function digestHtml(digest: Digest, origin: string): string {
  const base = origin.replace(/\/$/, "");
  const list = (section: Section) =>
    section.items.length
      ? `<ul style="margin:0 0 20px;padding-left:20px;">${section.items
          .map(
            (item) =>
              `<li style="margin:0 0 6px;">${item.date ? `<strong>${escapeHtml(shortDate(item.date))}</strong> ` : ""}<a href="${escapeHtml(base + item.path)}" style="color:#1d5c8c;">${escapeHtml(item.title)}</a>${item.detail ? ` <span style="color:#4d6a80;">${escapeHtml(item.detail)}</span>` : ""}</li>`,
          )
          .join("")}</ul>`
      : `<p style="margin:0 0 20px;color:#4d6a80;">${escapeHtml(section.empty)}</p>`;
  const body = sections(digest)
    .map(
      (section) =>
        `<h2 style="margin:0 0 8px;font-size:15px;">${escapeHtml(section.heading)}</h2>${list(section)}`,
    )
    .join("");
  const submissions = digest.submissions.length
    ? `<ul style="margin:0 0 20px;padding-left:20px;">${digest.submissions
        .map((row) => `<li>${escapeHtml(row.form)}: ${row.count}</li>`)
        .join("")}</ul>`
    : `<p style="margin:0 0 20px;color:#4d6a80;">None.</p>`;
  return `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px;background:#eaf3fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#13293d;font-size:14px;line-height:1.5;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #dbe6ef;border-radius:14px;padding:28px;">
    <p style="margin:0 0 4px;font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#4d6a80;">Lotus Festival board digest</p>
    <h1 style="margin:0 0 20px;font-size:20px;">Week of ${escapeHtml(shortDate(digest.today))}</h1>
    ${body}
    <h2 style="margin:0 0 8px;font-size:15px;">New website applications waiting</h2>
    ${submissions}
    <p style="margin:24px 0 0;"><a href="${escapeHtml(base)}/admin" style="color:#1d5c8c;">Open the back office</a></p>
  </div>
</body></html>`;
}

/** `a@x.org, b@y.org` → a list, dropping anything that is not an address. */
export function parseRecipients(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[,;\s]+/)
    .map((entry) => entry.trim())
    .filter((entry) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(entry));
}

export type DigestEnv = {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  DIGEST_TO?: string;
  SITE_URL?: string;
  NEXT_PUBLIC_SITE_URL?: string;
};

/** The digest's settings from `process.env`, for callers inside Next.js. */
export const digestEnvFromProcess = (): DigestEnv => ({
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  EMAIL_FROM: process.env.EMAIL_FROM,
  DIGEST_TO: process.env.DIGEST_TO,
  SITE_URL: process.env.SITE_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
});

export const siteOrigin = (env: DigestEnv) =>
  env.SITE_URL || env.NEXT_PUBLIC_SITE_URL || "https://lotusfestivalla.com";

export type SendDigestResult =
  { sent: true; id?: string; recipients: number } | { sent: false; reason: string };

export async function sendDigest(
  db: Db,
  env: DigestEnv,
  {
    now = new Date(),
    fetchImpl = fetch,
    once = true,
  }: {
    now?: Date;
    fetchImpl?: typeof fetch;
    /** Send at most one digest per day (the cron). Off for "Send now". */
    once?: boolean;
  } = {},
): Promise<SendDigestResult> {
  const recipients = parseRecipients(env.DIGEST_TO);
  if (!recipients.length) return { sent: false, reason: "DIGEST_TO is not set" };
  if (!env.RESEND_API_KEY) return { sent: false, reason: "RESEND_API_KEY is not set" };
  const digest = await buildDigest(db, now);
  const origin = siteOrigin(env);
  const response = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
      // A cron that fires twice in a day still sends one digest.
      ...(once ? { "idempotency-key": `lotus-digest-${digest.today}` } : {}),
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM ?? "Los Angeles Lotus Festival <onboarding@resend.dev>",
      to: recipients,
      subject: digestSubject(digest),
      html: digestHtml(digest, origin),
      text: digestText(digest, origin),
    }),
  });
  if (!response.ok) {
    return { sent: false, reason: `Resend answered ${response.status}: ${await response.text()}` };
  }
  const { id } = (await response.json().catch(() => ({}))) as { id?: string };
  return { sent: true, id, recipients: recipients.length };
}
