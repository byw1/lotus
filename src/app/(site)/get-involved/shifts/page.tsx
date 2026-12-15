import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { Container, Section, SectionHeading } from "@/components/ui/layout";
import { site } from "@/config/site";
import { FESTIVAL_DAYS, clockLabel } from "@/lib/crm/entities-people";
import { shiftSummaries } from "@/lib/crm/people";
import { getDb } from "@/lib/db";

import { ShiftSignupForm } from "./ShiftSignupForm";

export const metadata: Metadata = {
  title: "Volunteer shifts",
  description:
    "Pick a volunteer shift at the Los Angeles Lotus Festival and sign up. Volunteers are welcome from age 14.",
};

/**
 * The shifts the volunteer committee has opened, with places left, and a
 * sign-up form. Read from the operations database on each request; without
 * one, or before any shifts are opened, it points to the volunteer form.
 */
export default async function ShiftsPage() {
  await connection();
  const db = await getDb().catch(() => null);
  const shifts = db ? await shiftSummaries(db, site.year, { publicOnly: true }) : [];
  const open = shifts.filter((shift) => shift.taken < shift.spots);
  const choices = open.map((shift) => ({
    value: String(shift.id),
    label: `${FESTIVAL_DAYS.find((d) => d.value === shift.day)?.label ?? shift.day} · ${clockLabel(shift.starts_at)}–${clockLabel(shift.ends_at)} · ${shift.role}`,
    description: [
      shift.location,
      `${shift.spots - shift.taken} place${shift.spots - shift.taken === 1 ? "" : "s"} left`,
    ]
      .filter(Boolean)
      .join(" · "),
  }));

  return (
    <Section className="pt-14 sm:pt-20">
      <Container>
        <SectionHeading
          eyebrow="Get involved"
          title="Volunteer shifts"
          lede="Choose the shifts you can cover. You will get a reminder email before the festival, and you check in at the volunteer table when you arrive."
        />
        <div className="mt-10 max-w-2xl">
          {choices.length ? (
            <ShiftSignupForm shifts={choices} />
          ) : (
            <p className="text-fg-muted leading-relaxed">
              {shifts.length
                ? "Every open shift is full. Thank you! "
                : "Shifts for this year's festival are not open for sign-up yet. "}
              You can still offer your time with the{" "}
              <Link
                href="/get-involved#volunteer"
                className="text-lake underline-offset-4 hover:underline"
              >
                volunteer form
              </Link>
              , and the team will place you.
            </p>
          )}
        </div>
      </Container>
    </Section>
  );
}
