import type { Metadata } from "next";
import Link from "next/link";

import { NotConfigured, PageTitle } from "@/components/admin/ui";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import { BOOTH_TYPES } from "@/lib/crm/entities";
import { STATUS_TONE, statusLabel } from "@/lib/crm/entities-vendors";
import { getDb } from "@/lib/db";
import {
  PAPERWORK_DAYS_BEFORE,
  addDays,
  daysBetween,
  festivalStart,
  festivalToday,
  missingDocuments,
} from "@/lib/vendors/compliance";

import { saveFestivalStart } from "../actions";

export const metadata: Metadata = { title: "Missing documents" };

/**
 * Who still owes what, for every approved or confirmed booth this year,
 * counting down to the paperwork deadline 30 days before the festival.
 */
export default async function MissingDocumentsPage({
  searchParams,
}: PageProps<"/admin/vendors/missing">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;

  const params = await searchParams;
  const yearParam = Array.isArray(params.year) ? params.year[0] : params.year;
  const year = yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : site.year;
  const today = festivalToday();

  const start = await festivalStart(db, year);
  const dueOn = start ? addDays(start.startsOn, -PAPERWORK_DAYS_BEFORE) : null;
  const daysLeft = dueOn ? daysBetween(today, dueOn) : null;
  const booths = await missingDocuments(db, year, start?.startsOn ?? null, today);
  const onVendor = booths.reduce(
    (sum, booth) => sum + booth.problems.filter((p) => p.waitingOn === "vendor").length,
    0,
  );
  const toReview = booths.reduce(
    (sum, booth) => sum + booth.problems.filter((p) => p.waitingOn === "committee").length,
    0,
  );

  return (
    <div className="grid max-w-5xl gap-8">
      <PageTitle title="Missing documents" />

      <section
        aria-labelledby="countdown"
        className="border-line grid gap-3 rounded-xl border p-5 sm:grid-cols-[1fr_auto] sm:items-center"
      >
        <div>
          <h2 id="countdown" className="sr-only">
            Countdown
          </h2>
          {dueOn && daysLeft !== null ? (
            <>
              <p className="font-display text-4xl">
                {daysLeft > 0
                  ? `${daysLeft} day${daysLeft === 1 ? "" : "s"}`
                  : daysLeft === 0
                    ? "Due today"
                    : `${-daysLeft} day${daysLeft === -1 ? "" : "s"} overdue`}
              </p>
              <p className="text-fg-muted text-sm">
                Paperwork is due {dueOn}, {PAPERWORK_DAYS_BEFORE} days before the {year} festival
                starts on {start!.startsOn}
                {start!.from === "site" ? " (from the site's confirmed dates)" : ""}.
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-3xl">No festival date yet</p>
              <p className="text-fg-muted text-sm">
                Set the first day of the {year} festival once the City confirms it, and the
                countdown to the paperwork deadline ({PAPERWORK_DAYS_BEFORE} days before) starts.
                Until then, expiry dates are checked against today.
              </p>
            </>
          )}
        </div>
        <form action={saveFestivalStart.bind(null, year)} className="flex items-end gap-2 text-sm">
          <label className="grid gap-1">
            <span className="text-fg-muted text-xs">First day of the {year} festival</span>
            <input
              type="date"
              name="starts_on"
              defaultValue={start?.from === "admin" ? start.startsOn : ""}
              className="border-line rounded-md border px-2 py-1"
            />
          </label>
          <button
            type="submit"
            className="border-line hover:border-line-strong rounded-full border px-4 py-1.5"
          >
            Save
          </button>
        </form>
      </section>

      <p className="text-sm">
        {booths.length
          ? `${booths.length} booth${booths.length === 1 ? "" : "s"}: ${onVendor} item${onVendor === 1 ? "" : "s"} waiting on vendors, ${toReview} waiting for the committee to review.`
          : `Nothing outstanding for approved or confirmed ${year} booths.`}{" "}
        <span className="text-fg-muted">
          Only approved and confirmed booths are chased; applications are not.
        </span>
      </p>

      {booths.length ? (
        <div className="border-line overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-bg-sunken/60">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Vendor
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Booth
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Outstanding
                </th>
              </tr>
            </thead>
            <tbody>
              {booths.map((booth) => (
                <tr key={booth.boothId} className="border-line border-t align-top">
                  <td className="px-3 py-2">
                    <Link
                      href={`/admin/booths/${booth.boothId}`}
                      className="text-lake font-medium hover:underline"
                    >
                      {booth.organizationName}
                    </Link>
                    {booth.email ? (
                      <div>
                        <a href={`mailto:${booth.email}`} className="text-fg-muted hover:underline">
                          {booth.email}
                        </a>
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {booth.boothNumber ? `#${booth.boothNumber} · ` : ""}
                    {BOOTH_TYPES.find((type) => type.value === booth.boothType)?.label ??
                      booth.boothType}
                  </td>
                  <td className="px-3 py-2">
                    <ul className="grid gap-1">
                      {booth.problems.map((problem) => (
                        <li
                          key={problem.requirementId}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <span>{problem.label}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs ${STATUS_TONE[problem.status] ?? ""}`}
                          >
                            {problem.status === "approved"
                              ? "Expires too soon"
                              : statusLabel(problem.status)}
                          </span>
                          {problem.status === "approved" ? (
                            <span className="text-fg-muted text-xs">{problem.reason}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="text-fg-muted text-xs">
        To chase a vendor, open their booth and send them their own paperwork link.
      </p>
    </div>
  );
}
