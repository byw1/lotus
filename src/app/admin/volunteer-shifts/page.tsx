import type { Metadata } from "next";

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
import { FESTIVAL_DAYS, clockLabel } from "@/lib/crm/entities-people";
import { listSignups, remindersDue, shiftSummaries } from "@/lib/crm/people";
import { getDb } from "@/lib/db";

import { addVolunteerToShift, changeSignup, sendShiftReminders } from "../people-actions";

export const metadata: Metadata = { title: "Volunteer shifts" };

const NEXT_STATUS: Record<string, { status: string; label: string }[]> = {
  "signed-up": [
    { status: "checked-in", label: "Check in" },
    { status: "confirmed", label: "Confirmed" },
    { status: "cancelled", label: "Cancel" },
  ],
  confirmed: [
    { status: "checked-in", label: "Check in" },
    { status: "no-show", label: "No-show" },
    { status: "cancelled", label: "Cancel" },
  ],
  "checked-in": [{ status: "confirmed", label: "Undo check-in" }],
  "no-show": [{ status: "checked-in", label: "Check in" }],
};

/**
 * Shifts and who is on them, check-in on the day, and the reminder email.
 * Reminders go only when someone ticks the confirmation and presses send.
 */
export default async function VolunteerShiftsPage({
  searchParams,
}: PageProps<"/admin/volunteer-shifts">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;
  const query = await searchParams;
  const year = yearFrom(query.year, site.year);
  const here = `/admin/volunteer-shifts?year=${year}`;

  const [shifts, signups, ...due] = await Promise.all([
    shiftSummaries(db, year),
    listSignups(db, year),
    ...FESTIVAL_DAYS.map((day) => remindersDue(db, year, day.value)),
  ]);
  const totalSpots = shifts.reduce((sum, shift) => sum + shift.spots, 0);
  const totalTaken = shifts.reduce((sum, shift) => sum + Math.min(shift.taken, shift.spots), 0);

  return (
    <div className="grid gap-8">
      <PageTitle title={`Volunteer shifts, ${year}`}>
        <ButtonLink href="/admin/volunteer_shifts/new">Add shift</ButtonLink>
        <ButtonLink href={`/admin/volunteers?festival_year=${year}`} quiet>
          All volunteers
        </ButtonLink>
        <ButtonLink href="/get-involved/shifts" quiet>
          Public sign-up page
        </ButtonLink>
      </PageTitle>
      <YearPicker year={year} />
      <Notice message={query.message} />
      <p className="text-sm">
        {totalTaken} of {totalSpots} places filled across {shifts.length} shift
        {shifts.length === 1 ? "" : "s"}.
      </p>

      {FESTIVAL_DAYS.map((day, index) => {
        const today = shifts.filter((shift) => shift.day === day.value);
        if (!today.length) return null;
        const reminders = due[index];
        return (
          <Section key={day.value} title={day.label}>
            <form
              action={sendShiftReminders}
              className="border-line grid gap-2 rounded-xl border px-4 py-3 text-sm"
            >
              <Back to={here} year={year} />
              <input type="hidden" name="day" value={day.value} />
              {reminders.length ? (
                <>
                  <p>
                    <strong>{reminders.length}</strong>{" "}
                    {reminders.length === 1 ? "volunteer has" : "volunteers have"} not had a
                    reminder for {day.label}:{" "}
                    {reminders
                      .map((r) => r.name)
                      .slice(0, 12)
                      .join(", ")}
                    {reminders.length > 12 ? "…" : ""}
                  </p>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="confirm" className="h-5 w-5" /> Yes, email{" "}
                    {reminders.length === 1 ? "this person" : `these ${reminders.length} people`}{" "}
                    their {day.label} shift times now
                  </label>
                  <div>
                    <button type="submit" className={primaryButton}>
                      Send reminders
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-fg-muted">
                  Everyone with an email address has been reminded for {day.label}.
                </p>
              )}
            </form>

            {today.map((shift) => {
              const people = signups.filter((s) => Number(s.shift_id) === shift.id);
              return (
                <div key={shift.id} className="border-line grid gap-2 rounded-xl border px-4 py-3">
                  <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                    <a
                      href={`/admin/volunteer_shifts/${shift.id}`}
                      className="text-lake font-medium hover:underline"
                    >
                      {shift.role}
                    </a>
                    <span>
                      {clockLabel(shift.starts_at)}–{clockLabel(shift.ends_at)}
                      {shift.location ? ` · ${shift.location}` : ""}
                    </span>
                    <span className={shift.taken < shift.spots ? "font-medium" : "text-fg-muted"}>
                      {shift.taken}/{shift.spots} signed up · {shift.checked_in} here
                    </span>
                    {!shift.public ? (
                      <span className="text-fg-muted">(not on the website)</span>
                    ) : null}
                  </div>
                  {people.length ? (
                    <ul className="grid gap-1 text-sm">
                      {people.map((person) => (
                        <li key={person.id} className="flex flex-wrap items-center gap-2">
                          <span className={person.status === "checked-in" ? "font-medium" : ""}>
                            {person.name}
                          </span>
                          <span className="text-fg-muted">
                            {person.status}
                            {person.under_18 && !person.guardian_form
                              ? " · under 18, guardian form missing"
                              : ""}
                            {person.reminded_at ? " · reminded" : ""}
                          </span>
                          {person.phone ? (
                            <a href={`tel:${person.phone}`} className="text-lake hover:underline">
                              {person.phone}
                            </a>
                          ) : null}
                          <span className="ml-auto flex gap-1">
                            {(NEXT_STATUS[person.status] ?? []).map((next) => (
                              <form key={next.status} action={changeSignup}>
                                <Back to={here} />
                                <input type="hidden" name="id" value={person.id} />
                                <input type="hidden" name="status" value={next.status} />
                                <button
                                  type="submit"
                                  className={
                                    next.status === "checked-in" ? primaryButton : smallButton
                                  }
                                >
                                  {next.label}
                                </button>
                              </form>
                            ))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <details className="text-sm">
                    <summary className="text-lake cursor-pointer">
                      Add someone to this shift
                    </summary>
                    <form
                      action={addVolunteerToShift}
                      className="mt-2 grid gap-2 md:grid-cols-4 md:items-end"
                    >
                      <Back to={here} />
                      <input type="hidden" name="shift_id" value={shift.id} />
                      <input name="name" placeholder="Name" required className={inputClass} />
                      <input name="email" type="email" placeholder="Email" className={inputClass} />
                      <input name="phone" type="tel" placeholder="Phone" className={inputClass} />
                      <button type="submit" className={smallButton}>
                        Add
                      </button>
                    </form>
                  </details>
                </div>
              );
            })}
          </Section>
        );
      })}

      {!shifts.length ? (
        <p className="text-fg-muted text-sm">
          No shifts for {year} yet. Add the jobs that need people, mark them open for sign-up, and
          they appear on the website.
        </p>
      ) : null}
    </div>
  );
}
