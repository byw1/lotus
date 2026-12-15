import type { Metadata } from "next";
import Link from "next/link";

import {
  Back,
  inputClass,
  Notice,
  primaryButton,
  Section,
  smallButton,
  YearPicker,
  yearFrom,
} from "@/components/admin/people-ui";
import { ButtonLink, NotConfigured, PageTitle } from "@/components/admin/ui";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import {
  FESTIVAL_DAYS,
  PERFORMER_STATUSES,
  SET_LENGTHS,
  STAGES,
  TIMES,
  clockLabel,
} from "@/lib/crm/entities-people";
import { findConflicts, groupSlots, listSlots, slotEnd } from "@/lib/crm/people";
import { getDb } from "@/lib/db";

import { decidePerformer, scheduleAct, unscheduleAct } from "../people-actions";

export const metadata: Metadata = { title: "Program and performers" };

const label = (options: { value: string; label: string }[], value: unknown) =>
  options.find((option) => option.value === String(value))?.label ?? String(value ?? "");

/**
 * The entertainment committee's page: decide on each act, then build the
 * schedule for each stage and day, and print it as a run sheet.
 */
export default async function ProgramPage({ searchParams }: PageProps<"/admin/program">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;
  const query = await searchParams;
  const year = yearFrom(query.year, site.year);
  const here = `/admin/program?year=${year}`;

  const [performers, slots] = await Promise.all([
    db.query(
      `SELECT id, name, status, performance_type, set_minutes, available_days, video_url,
              indemnity_signed, microphones, pronunciation
       FROM performers WHERE festival_year = $1 ORDER BY lower(name)`,
      [year],
    ),
    listSlots(db, year),
  ]);
  const conflicts = findConflicts(slots);
  const scheduled = new Set(slots.map((slot) => Number(slot.performer_id)));
  const accepted = performers.filter((p) => p.status === "accepted");
  const undecided = performers.filter((p) =>
    ["applied", "reviewing", "waitlisted"].includes(String(p.status)),
  );

  return (
    <div className="grid gap-8">
      <PageTitle title={`Program, ${year}`}>
        <ButtonLink href="/admin/performers/new">Add performer</ButtonLink>
        <ButtonLink href={`/admin/performers?festival_year=${year}`} quiet>
          All performers
        </ButtonLink>
      </PageTitle>
      <YearPicker year={year} />
      <Notice message={query.message} />

      <Section title={`To decide (${undecided.length})`}>
        {undecided.length ? (
          <ul className="grid gap-2">
            {undecided.map((p) => (
              <li
                key={String(p.id)}
                className="border-line flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3"
              >
                <Link
                  href={`/admin/performers/${p.id}`}
                  className="text-lake font-medium hover:underline"
                >
                  {String(p.name)}
                </Link>
                <span className="text-fg-muted text-sm">
                  {label(PERFORMER_STATUSES, p.status)} · {String(p.performance_type)} ·{" "}
                  {String(p.set_minutes)} min · {String(p.available_days ?? "any day")}
                </span>
                {p.video_url ? (
                  <a
                    href={String(p.video_url)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-lake text-sm hover:underline"
                  >
                    Video
                  </a>
                ) : null}
                <span className="ml-auto flex gap-2">
                  {(["accepted", "waitlisted", "declined"] as const).map((status) => (
                    <form key={status} action={decidePerformer}>
                      <Back to={here} />
                      <input type="hidden" name="id" value={String(p.id)} />
                      <input type="hidden" name="status" value={status} />
                      <button
                        type="submit"
                        className={status === "accepted" ? primaryButton : smallButton}
                      >
                        {status === "accepted"
                          ? "Accept"
                          : status === "declined"
                            ? "Decline"
                            : "Waitlist"}
                      </button>
                    </form>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-sm">
            No acts waiting. Applications from the website&apos;s performer form appear here.
          </p>
        )}
      </Section>

      <Section title="Put an act on a stage">
        {accepted.length ? (
          <form action={scheduleAct} className="grid gap-3 md:grid-cols-6 md:items-end">
            <Back to={here} year={year} />
            <label className="grid gap-1 text-sm font-medium md:col-span-2">
              Act
              <select name="performer_id" required className={inputClass}>
                {accepted.map((p) => (
                  <option key={String(p.id)} value={String(p.id)}>
                    {String(p.name)} ({String(p.set_minutes)} min)
                    {scheduled.has(Number(p.id)) ? " · scheduled" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Day
              <select name="day" className={inputClass}>
                {FESTIVAL_DAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Stage
              <select name="stage" className={inputClass}>
                {STAGES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Starts
              <select name="starts_at" defaultValue="12:00" className={inputClass}>
                {TIMES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Length
              <select name="minutes" defaultValue="" className={inputClass}>
                <option value="">Their set length</option>
                {SET_LENGTHS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="md:col-span-6">
              <button type="submit" className={primaryButton}>
                Add to schedule
              </button>
            </div>
          </form>
        ) : (
          <p className="text-fg-muted text-sm">Accept an act first.</p>
        )}
      </Section>

      {conflicts.length ? (
        <div role="alert" className="border-rose/60 bg-rose/10 rounded-xl border px-4 py-3 text-sm">
          <p className="font-medium">Schedule clashes</p>
          <ul className="mt-1 list-disc pl-5">
            {conflicts.map((c) => (
              <li key={`${c.a.id}-${c.b.id}`}>
                {c.a.performer_name} ({clockLabel(c.a.starts_at)}) and {c.b.performer_name} (
                {clockLabel(c.b.starts_at)}), {label(FESTIVAL_DAYS, c.a.day)}: {c.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {groupSlots(slots).map((group) => (
        <Section
          key={`${group.day}-${group.stage}`}
          title={`${label(FESTIVAL_DAYS, group.day)}, ${label(STAGES, group.stage)}`}
          aside={
            <a
              href={`/admin/program/run-sheet?year=${year}&day=${group.day}&stage=${group.stage}`}
              target="_blank"
              rel="noreferrer"
              className={smallButton}
            >
              Print run sheet
            </a>
          }
        >
          <div className="border-line overflow-x-auto rounded-xl border">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg-sunken/60">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Time
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Act
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Mics
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Indemnity
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {group.slots.map((slot) => (
                  <tr key={slot.id} className="border-line border-t">
                    <td className="px-3 py-2 whitespace-nowrap">
                      {clockLabel(slot.starts_at)}–{clockLabel(slotEnd(slot))}
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/admin/performers/${slot.performer_id}`}
                        className="text-lake hover:underline"
                      >
                        {slot.performer_name}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{slot.microphones ?? "?"}</td>
                    <td className="px-3 py-2">
                      {slot.indemnity_signed ? "Signed" : <strong>Missing</strong>}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <form action={unscheduleAct}>
                        <Back to={here} />
                        <input type="hidden" name="id" value={slot.id} />
                        <button type="submit" className={smallButton}>
                          Remove
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ))}

      {!slots.length ? (
        <p className="text-fg-muted text-sm">Nothing scheduled yet for {year}.</p>
      ) : null}
    </div>
  );
}
