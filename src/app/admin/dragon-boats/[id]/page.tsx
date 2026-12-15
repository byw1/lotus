import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  Back,
  inputClass,
  Notice,
  primaryButton,
  Section,
  smallButton,
} from "@/components/admin/people-ui";
import { ButtonLink, NotConfigured, PageTitle } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/session";
import { CREW_ROLES } from "@/lib/crm/entities-people";
import { CREW_SIZE, teamGaps } from "@/lib/crm/people";
import { getDb } from "@/lib/db";

import { addCrewMember, removeCrewMember, toggleWaiver } from "../../people-actions";

export const metadata: Metadata = { title: "Dragon boat crew" };

/** One team's crew: names, roles and whether each waiver is in. */
export default async function CrewPage({
  params,
  searchParams,
}: PageProps<"/admin/dragon-boats/[id]">) {
  await requireAdmin();
  const teamId = Number((await params).id);
  if (!Number.isInteger(teamId) || teamId <= 0) notFound();
  const db = await getDb();
  if (!db) return <NotConfigured />;
  const query = await searchParams;

  const [[team], crew] = await Promise.all([
    db.query("SELECT * FROM dragon_teams WHERE id = $1", [teamId]),
    db.query(
      `SELECT * FROM dragon_crew WHERE team_id = $1
       ORDER BY CASE role WHEN 'drummer' THEN 0 WHEN 'paddler' THEN 1 WHEN 'steersman' THEN 2 ELSE 3 END, id`,
      [teamId],
    ),
  ]);
  if (!team) notFound();
  const here = `/admin/dragon-boats/${teamId}`;
  const gaps = teamGaps({
    crew: crew.filter((c) => c.role !== "alternate").length,
    everyone: crew.length,
    waivers: crew.filter((c) => c.waiver_signed).length,
    has_drummer: crew.filter((c) => c.role === "drummer").length,
    has_steersman: crew.filter((c) => c.role === "steersman").length,
  });

  return (
    <div className="grid gap-8">
      <PageTitle title={String(team.name)}>
        <ButtonLink href={`/admin/dragon_teams/${teamId}`} quiet>
          Edit team details
        </ButtonLink>
        <ButtonLink href={`/admin/dragon-boats?year=${team.festival_year}`} quiet>
          All teams
        </ButtonLink>
      </PageTitle>
      <Notice message={query.message} />
      <p className="text-sm">
        Captain: {String(team.captain_name ?? "not set")}
        {team.captain_email ? (
          <>
            {" · "}
            <a href={`mailto:${team.captain_email}`} className="text-lake hover:underline">
              {String(team.captain_email)}
            </a>
          </>
        ) : null}
        {" · "}
        {gaps.length ? <strong>Still needs {gaps.join(", ")}</strong> : "Ready to race"}
      </p>

      <Section title={`Crew (${crew.length}; ${CREW_SIZE} race, plus alternates)`}>
        {crew.length ? (
          <ul className="border-line divide-line divide-y rounded-xl border">
            {crew.map((member) => (
              <li
                key={String(member.id)}
                className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm"
              >
                <span className="font-medium">{String(member.name)}</span>
                <span className="text-fg-muted">
                  {CREW_ROLES.find((r) => r.value === member.role)?.label}
                </span>
                <span className="ml-auto flex gap-2">
                  <form action={toggleWaiver}>
                    <Back to={here} />
                    <input type="hidden" name="id" value={String(member.id)} />
                    <input type="hidden" name="signed" value={member.waiver_signed ? "0" : "1"} />
                    <button
                      type="submit"
                      className={member.waiver_signed ? smallButton : primaryButton}
                    >
                      {member.waiver_signed ? "Waiver in ✓" : "Mark waiver in"}
                    </button>
                  </form>
                  <form action={removeCrewMember}>
                    <Back to={here} />
                    <input type="hidden" name="id" value={String(member.id)} />
                    <button type="submit" className={smallButton}>
                      Remove
                    </button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-sm">No crew yet.</p>
        )}
      </Section>

      <Section title="Add a crew member">
        <form action={addCrewMember} className="grid gap-3 md:grid-cols-4 md:items-end">
          <Back to={here} />
          <input type="hidden" name="team_id" value={teamId} />
          <label className="grid gap-1 text-sm font-medium md:col-span-2">
            Name
            <input name="name" required maxLength={120} className={inputClass} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Role
            <select name="role" defaultValue="paddler" className={inputClass}>
              {CREW_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" name="waiver" className="h-5 w-5" /> Waiver signed
          </label>
          <div className="md:col-span-4">
            <button type="submit" className={primaryButton}>
              Add
            </button>
          </div>
        </form>
      </Section>
      <p className="text-fg-muted text-sm">
        <Link href="/dragon-boats" className="hover:underline">
          The public dragon boat page
        </Link>{" "}
        explains the crew of eight: a drummer, six paddlers and a steersman.
      </p>
    </div>
  );
}
