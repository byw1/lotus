import type { Metadata } from "next";
import { headers } from "next/headers";

import { NotConfigured, PageTitle } from "@/components/admin/ui";
import { hasRole } from "@/lib/admin/auth";
import { requireAdmin } from "@/lib/admin/session";
import { getDb } from "@/lib/db";
import { listBackups } from "@/lib/ops/backup";
import { backupBucket } from "@/lib/ops/bindings";
import {
  buildDigest,
  digestEnvFromProcess,
  digestSubject,
  digestText,
  parseRecipients,
  siteOrigin,
} from "@/lib/ops/digest";

import { backUpNow, sendDigestNow } from "./actions";

export const metadata: Metadata = { title: "Automations" };

/**
 * The three things that run without anyone pressing a button: the nightly
 * backup, the calendar feed and the Monday digest. Shows whether each is set
 * up, and lets an admin run the first and last by hand.
 */
export default async function Automations({ searchParams }: PageProps<"/admin/automations">) {
  const email = await requireAdmin();
  const isAdmin = hasRole(email, "admin");
  const canEdit = hasRole(email, "editor");
  const db = await getDb();
  if (!db) return <NotConfigured />;

  const notice = (await searchParams).notice;
  const host = (await headers()).get("host");
  const origin = host
    ? `${host.startsWith("localhost") ? "http" : "https"}://${host}`
    : siteOrigin(digestEnvFromProcess());

  const bucket = await backupBucket();
  const backups = bucket ? (await listBackups(bucket)).slice(0, 14) : [];

  const token = process.env.CALENDAR_FEED_TOKEN?.trim();
  const feedReady = Boolean(token && token.length >= 24);

  const recipients = parseRecipients(process.env.DIGEST_TO);
  const digest = await buildDigest(db);

  const button =
    "bg-lake-solid hover:bg-lake-deep rounded-full px-5 py-2 text-sm font-medium text-white";
  const card = "grid gap-3 rounded-lg border border-current/15 p-5";

  return (
    <div className="grid max-w-3xl gap-8">
      <PageTitle title="Automations" />
      {typeof notice === "string" && (
        <p role="status" className="bg-lake-soft rounded-md px-4 py-2 text-sm">
          {notice}
        </p>
      )}

      <section aria-labelledby="backups" className={card}>
        <h2 id="backups" className="font-semibold">
          Nightly backup
        </h2>
        <p className="text-fg-muted text-sm">
          Every night at about 2 a.m. the whole database is saved as a SQL file to a separate R2
          bucket. The last 35 days are kept, and the copy from the 1st of each month is kept for
          good. Cloudflare&apos;s own Time Travel (7 days on the free plan) is the quicker way to
          undo a mistake; these files survive even if the database is deleted.
        </p>
        {bucket ? (
          <>
            {canEdit ? (
              <form action={backUpNow}>
                <button type="submit" className={button}>
                  Back up now
                </button>
              </form>
            ) : null}
            {backups.length ? (
              <ul className="text-sm">
                {backups.map((backup) => {
                  const file = backup.key.replace(/^d1\//, "");
                  return (
                    <li key={backup.key}>
                      {isAdmin ? (
                        <a
                          className="text-lake underline-offset-4 hover:underline"
                          href={`/admin/automations/backups/${file}`}
                        >
                          {file}
                        </a>
                      ) : (
                        file
                      )}{" "}
                      <span className="text-fg-muted">{Math.ceil(backup.size / 1024)} KB</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm">No backups yet.</p>
            )}
          </>
        ) : (
          <p className="text-sm">
            Not available here: the <code>BACKUPS</code> R2 bucket binding only exists on Cloudflare
            (and in <code>npm run preview</code>).
          </p>
        )}
      </section>

      <section aria-labelledby="calendar" className={card}>
        <h2 id="calendar" className="font-semibold">
          Calendar feed
        </h2>
        <p className="text-fg-muted text-sm">
          Grant deadlines and opening dates, open tasks with a due date, and sponsor follow-ups, as
          a calendar you can subscribe to in Google Calendar, Apple Calendar or Outlook. It
          refreshes every few hours. Anyone with the link can read it, so share it only with the
          board; changing <code>CALENDAR_FEED_TOKEN</code> cuts off every old link.
        </p>
        {feedReady ? (
          <p className="text-sm break-all">
            <code>{`${origin}/feeds/calendar/${token}`}</code>
          </p>
        ) : (
          <p className="text-sm">
            Off. Set the <code>CALENDAR_FEED_TOKEN</code> secret to a random string of at least 24
            characters to turn it on.
          </p>
        )}
      </section>

      <section aria-labelledby="digest" className={card}>
        <h2 id="digest" className="font-semibold">
          Monday board digest
        </h2>
        <p className="text-fg-muted text-sm">
          Every Monday at about 7 a.m. an email goes to the addresses in the <code>DIGEST_TO</code>{" "}
          secret, which the board sets.{" "}
          {recipients.length
            ? `It currently goes to ${recipients.length} address${recipients.length === 1 ? "" : "es"}.`
            : "It is not set, so nothing is sent."}
        </p>
        {isAdmin && recipients.length && process.env.RESEND_API_KEY ? (
          <form action={sendDigestNow}>
            <button type="submit" className={button}>
              Send this week&apos;s digest now
            </button>
          </form>
        ) : null}
        <details>
          <summary className="cursor-pointer text-sm">Preview: {digestSubject(digest)}</summary>
          <pre className="bg-bg-sunken/40 mt-3 overflow-x-auto rounded-md p-4 text-xs whitespace-pre-wrap">
            {digestText(digest, origin)}
          </pre>
        </details>
      </section>
    </div>
  );
}
