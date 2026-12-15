import type { Metadata } from "next";

import { UploadForm } from "@/components/documents/UploadForm";
import { site } from "@/config/site";
import { BOOTH_TYPES } from "@/lib/crm/entities";
import { DONE_STATUSES, STATUS_TONE, statusLabel } from "@/lib/crm/entities-vendors";
import { getDb } from "@/lib/db";
import { ACCEPT_ATTRIBUTE, getStore } from "@/lib/documents";
import { boothForToken } from "@/lib/vendors/access";
import {
  PAPERWORK_DAYS_BEFORE,
  addDays,
  boothChecklist,
  festivalStart,
} from "@/lib/vendors/compliance";

export const metadata: Metadata = {
  title: "Your booth paperwork",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * A vendor's own page, opened from the link the committee emailed them. No
 * account: the signed link names one booth. Shows that booth's checklist and
 * lets the vendor upload a file for each item still needed. Nothing else about
 * the festival's vendors is reachable from here.
 */
export default async function VendorPage({ params, searchParams }: PageProps<"/vendor/[token]">) {
  const { token } = await params;
  const query = await searchParams;
  const db = await getDb();
  const booth = db ? await boothForToken(db, token) : null;

  if (!db || !booth) {
    return (
      <Shell>
        <h1 className="font-display text-4xl">This link does not work any more</h1>
        <p className="text-fg-muted mt-3">
          Paperwork links expire, and a new one replaces the old. Write to{" "}
          <a className="text-lake underline" href={`mailto:${site.contact.email}`}>
            {site.contact.email}
          </a>{" "}
          and we will send you a fresh one.
        </p>
      </Shell>
    );
  }

  const [items, start, store] = await Promise.all([
    boothChecklist(db, booth.id),
    festivalStart(db, booth.festival_year),
    getStore(),
  ]);
  const shown = items.filter(
    (item) =>
      item.status !== "waived" &&
      (item.def?.appliesTo.includes(booth.booth_type) || item.status !== "missing"),
  );
  const dueOn = start ? addDays(start.startsOn, -PAPERWORK_DAYS_BEFORE) : null;
  const remaining = shown.filter((item) => !DONE_STATUSES.includes(item.status as never)).length;
  const error = typeof query.error === "string" ? query.error.slice(0, 200) : null;

  return (
    <Shell>
      <p className="text-fg-muted text-sm tracking-[0.18em] uppercase">
        {site.editionOrdinal} Los Angeles Lotus Festival
      </p>
      <h1 className="font-display mt-1 text-4xl">{booth.organization_name}</h1>
      <p className="text-fg-muted mt-2">
        {BOOTH_TYPES.find((type) => type.value === booth.booth_type)?.label ?? booth.booth_type}
        {booth.booth_number ? ` · booth ${booth.booth_number}` : ""} · {booth.festival_year}
      </p>

      <div className="border-line mt-6 rounded-xl border p-4">
        <p className="font-medium">
          {remaining
            ? `${remaining} item${remaining === 1 ? "" : "s"} still to do.`
            : "That is everything. Thank you."}
        </p>
        <p className="text-fg-muted text-sm">
          {dueOn
            ? `Everything is due by ${longDate(dueOn)}, ${PAPERWORK_DAYS_BEFORE} days before the festival.`
            : "We will confirm the due date once the festival dates are set."}{" "}
          Upload a PDF or a clear photo, up to 10 MB each.
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-rose-deep mt-4">
          {error}
        </p>
      ) : query.sent ? (
        <p role="status" className="mt-4">
          Got it, thank you. We will review it.
        </p>
      ) : null}

      <ul className="mt-6 grid gap-4">
        {shown.map((item) => {
          const done = DONE_STATUSES.includes(item.status as never);
          return (
            <li key={item.id} className="border-line grid gap-2 rounded-xl border p-4">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-medium">{item.def?.label ?? item.kind}</h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs ${STATUS_TONE[item.status] ?? ""}`}
                >
                  {item.status === "submitted"
                    ? "Received, being reviewed"
                    : statusLabel(item.status)}
                </span>
              </div>
              {item.def ? <p className="text-fg-muted text-sm">{item.def.help}</p> : null}
              {item.status === "rejected" && item.notes ? (
                <p className="text-sm">
                  <span className="font-medium">From the committee:</span> {item.notes}
                </p>
              ) : null}
              {item.document_name ? (
                <p className="text-fg-muted text-xs">On file: {item.document_name}</p>
              ) : null}
              {!done && store ? (
                <UploadForm
                  action={`/vendor/${token}/upload`}
                  fields={{ requirement_id: String(item.id) }}
                  accept={ACCEPT_ATTRIBUTE}
                  label={item.document_id ? "Send a new file" : "Upload"}
                  compact
                />
              ) : null}
            </li>
          );
        })}
      </ul>

      <p className="text-fg-muted mt-8 text-sm">
        Questions, or a file that will not upload? Write to{" "}
        <a className="text-lake underline" href={`mailto:${site.contact.email}`}>
          {site.contact.email}
        </a>
        . Keep this page&rsquo;s link to yourself: anyone with it can add files to your checklist.
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="mx-auto min-h-dvh max-w-2xl bg-white px-5 py-12">
      {children}
    </main>
  );
}
