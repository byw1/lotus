import type { Metadata } from "next";
import Link from "next/link";

import {
  Back,
  inputClass,
  Notice,
  primaryButton,
  smallButton,
  yearFrom,
} from "@/components/admin/people-ui";
import { NotConfigured } from "@/components/admin/ui";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import { FESTIVAL_DAYS, INCIDENT_KINDS, STAGES, clockLabel } from "@/lib/crm/entities-people";
import {
  dayBooths,
  laNow,
  listSlots,
  nowAndNext,
  openIncidents,
  shiftSummaries,
  slotEnd,
} from "@/lib/crm/people";
import { getDb } from "@/lib/db";

import { addIncident, checkInVendor, closeIncident } from "../people-actions";

export const metadata: Metadata = { title: "Festival day" };

const BOOTH_LABEL: Record<string, string> = {
  food: "Food",
  boutique: "Boutique",
  community: "Community",
  sponsor: "Sponsor",
  "beer-garden": "Beer garden",
  eco: "Eco",
  other: "Other",
};

/**
 * Festival day on a phone: what is on each stage now and next, where a booth
 * is, vendor check-in as they arrive, and the incident and lost-and-found log.
 * One column, big buttons, every action a plain form.
 */
export default async function DayOfPage({ searchParams }: PageProps<"/admin/day-of">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;
  const query = await searchParams;
  const year = yearFrom(query.year, site.year);
  const clock = laNow();
  const day =
    typeof query.day === "string" && FESTIVAL_DAYS.some((d) => d.value === query.day)
      ? query.day
      : clock.weekday === "sunday"
        ? "sunday"
        : "saturday";
  const now =
    typeof query.at === "string" && /^\d{2}:\d{2}$/.test(query.at) ? query.at : clock.time;
  const q = typeof query.q === "string" ? query.q.trim().toLowerCase().slice(0, 80) : "";
  const here = `/admin/day-of?year=${year}&day=${day}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  const [slots, booths, log, shifts] = await Promise.all([
    listSlots(db, year),
    dayBooths(db, year),
    openIncidents(db, year),
    shiftSummaries(db, year),
  ]);
  const stages = nowAndNext(slots, day, now);
  const shown = q
    ? booths.filter((b) =>
        `${b.organization_name} ${b.booth_number ?? ""} ${b.booth_type}`.toLowerCase().includes(q),
      )
    : booths;
  const arrived = booths.filter((b) => b.checked_in_at).length;
  const open = log.filter((entry) => entry.status === "open");
  const shiftsNow = shifts.filter(
    (shift) => shift.day === day && shift.starts_at <= now && now < shift.ends_at,
  );

  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-display text-3xl">Festival day</h1>
        <nav aria-label="Day" className="flex gap-2 text-sm">
          {FESTIVAL_DAYS.map((d) => (
            <Link
              key={d.value}
              href={`/admin/day-of?year=${year}&day=${d.value}`}
              aria-current={d.value === day ? "page" : undefined}
              className={d.value === day ? primaryButton : smallButton}
            >
              {d.label}
            </Link>
          ))}
        </nav>
      </div>
      <p className="text-fg-muted text-sm">
        {clockLabel(now)} in Los Angeles · {arrived}/{booths.length} vendors in · {open.length} open
        log entr{open.length === 1 ? "y" : "ies"}
      </p>
      <Notice message={query.message} />

      <section aria-labelledby="on-now" className="grid gap-2">
        <h2 id="on-now" className="font-display text-2xl">
          On now
        </h2>
        {stages.map(({ stage, current, next }) => (
          <div key={stage} className="border-line rounded-xl border px-4 py-3">
            <p className="text-fg-muted text-xs tracking-wide uppercase">
              {STAGES.find((s) => s.value === stage)?.label}
            </p>
            <p className="text-lg font-medium">
              {current
                ? `${current.performer_name} until ${clockLabel(slotEnd(current))}`
                : "Nothing on"}
            </p>
            {next ? (
              <p className="text-sm">
                Next: {next.performer_name} at {clockLabel(next.starts_at)}
              </p>
            ) : null}
          </div>
        ))}
        <p className="text-sm">
          <a
            href={`/admin/program/run-sheet?year=${year}&day=${day}&stage=main`}
            className="text-lake hover:underline"
          >
            Main stage run sheet
          </a>
          {" · "}
          <a
            href={`/admin/program/run-sheet?year=${year}&day=${day}&stage=children`}
            className="text-lake hover:underline"
          >
            Children&apos;s stage run sheet
          </a>
        </p>
      </section>

      <section aria-labelledby="log-it" className="grid gap-2">
        <h2 id="log-it" className="font-display text-2xl">
          Log something
        </h2>
        <form action={addIncident} className="grid gap-2">
          <Back to={here} year={year} />
          <select name="kind" aria-label="Kind" className={inputClass}>
            {INCIDENT_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
          <textarea
            name="summary"
            required
            rows={3}
            maxLength={4000}
            aria-label="What happened"
            placeholder="What happened, or what was lost or found (describe it)"
            className={inputClass}
          />
          <input
            name="location"
            aria-label="Where"
            placeholder="Where (booth, stage, gate)"
            className={inputClass}
          />
          <button type="submit" className={`${primaryButton} py-3 text-base`}>
            Log it
          </button>
        </form>
        {log.length ? (
          <ul className="grid gap-2">
            {log.map((entry) => (
              <li
                key={String(entry.id)}
                className="border-line grid gap-1 rounded-xl border px-4 py-3 text-sm"
              >
                <p>
                  <strong>{INCIDENT_KINDS.find((k) => k.value === entry.kind)?.label}</strong>
                  {entry.location ? ` · ${entry.location}` : ""}
                  <span className="text-fg-muted">
                    {" · "}
                    {new Date(String(entry.occurred_at)).toLocaleTimeString("en-US", {
                      timeZone: "America/Los_Angeles",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                    {entry.status === "resolved" ? " · resolved" : ""}
                  </span>
                </p>
                <p className="whitespace-pre-line">{String(entry.summary)}</p>
                {entry.status === "open" ? (
                  <form action={closeIncident} className="flex gap-2">
                    <Back to={here} />
                    <input type="hidden" name="id" value={String(entry.id)} />
                    <input
                      name="resolution"
                      aria-label="How it was resolved"
                      placeholder="How it was resolved"
                      className={inputClass}
                    />
                    <button type="submit" className={smallButton}>
                      Resolve
                    </button>
                  </form>
                ) : entry.resolution ? (
                  <p className="text-fg-muted">{String(entry.resolution)}</p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section aria-labelledby="vendors" className="grid gap-2">
        <h2 id="vendors" className="font-display text-2xl">
          Booths and vendor check-in
        </h2>
        <form className="flex gap-2">
          <input type="hidden" name="year" value={year} />
          <input type="hidden" name="day" value={day} />
          <input
            name="q"
            type="search"
            defaultValue={q}
            aria-label="Find a booth"
            placeholder="Find a booth by name or number"
            className={inputClass}
          />
          <button type="submit" className={smallButton}>
            Find
          </button>
        </form>
        <ul className="grid gap-2">
          {shown.map((booth) => {
            const missing = [
              !booth.fee_paid && "fee",
              booth.booth_type === "food" && !booth.health_permit && "health permit",
              !booth.insurance && "insurance",
            ].filter(Boolean);
            return (
              <li
                key={booth.id}
                className="border-line flex items-center gap-3 rounded-xl border px-4 py-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {booth.booth_number ? `#${booth.booth_number} · ` : ""}
                    {booth.organization_name}
                  </p>
                  <p className="text-fg-muted">
                    {BOOTH_LABEL[booth.booth_type] ?? booth.booth_type}
                    {missing.length ? ` · missing ${missing.join(", ")}` : ""}
                  </p>
                </div>
                <form action={checkInVendor}>
                  <Back to={here} />
                  <input type="hidden" name="id" value={booth.id} />
                  {booth.checked_in_at ? <input type="hidden" name="undo" value="1" /> : null}
                  <button
                    type="submit"
                    className={booth.checked_in_at ? smallButton : `${primaryButton} py-3`}
                  >
                    {booth.checked_in_at ? "In ✓" : "Check in"}
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
        {!shown.length ? (
          <p className="text-fg-muted text-sm">
            {q ? "No booth matches." : "No approved or confirmed booths for this year."}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="volunteers" className="grid gap-2">
        <h2 id="volunteers" className="font-display text-2xl">
          Volunteers on shift now
        </h2>
        {shiftsNow.length ? (
          <ul className="grid gap-1 text-sm">
            {shiftsNow.map((shift) => (
              <li key={shift.id}>
                {shift.role}
                {shift.location ? `, ${shift.location}` : ""}: {shift.checked_in}/{shift.spots} here
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-sm">No shift running right now.</p>
        )}
        <Link
          href={`/admin/volunteer-shifts?year=${year}`}
          className={`${smallButton} justify-self-start`}
        >
          Volunteer check-in
        </Link>
      </section>
    </div>
  );
}
