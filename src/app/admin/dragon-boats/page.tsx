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
import { FESTIVAL_DAYS, HEAT_ROUNDS, TIMES, clockLabel } from "@/lib/crm/entities-people";
import {
  CREW_SIZE,
  formatRaceTime,
  heatWinner,
  listHeats,
  standings,
  teamGaps,
  teamSummaries,
} from "@/lib/crm/people";
import { getDb } from "@/lib/db";

import { createHeat, deleteHeat, saveHeatResult } from "../people-actions";

export const metadata: Metadata = { title: "Dragon boats" };

/**
 * The race committee's page: which teams are ready (eight crew, a drummer, a
 * steersman, every waiver in), the heat list with Red Dragon against Black
 * Dragon, times as they come in, and the standings.
 */
export default async function DragonBoatsPage({ searchParams }: PageProps<"/admin/dragon-boats">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;
  const query = await searchParams;
  const year = yearFrom(query.year, site.year);
  const here = `/admin/dragon-boats?year=${year}`;

  const [teams, heats] = await Promise.all([teamSummaries(db, year), listHeats(db, year)]);
  const racing = teams.filter((team) => !["declined", "withdrew"].includes(String(team.status)));
  const table = standings(heats);

  return (
    <div className="grid gap-8">
      <PageTitle title={`Dragon boats, ${year}`}>
        <ButtonLink href="/admin/dragon_teams/new">Add team</ButtonLink>
        <ButtonLink href={`/admin/board/dragon_teams?year=${year}`} quiet>
          Team board
        </ButtonLink>
      </PageTitle>
      <YearPicker year={year} />
      <Notice message={query.message} />

      <Section title={`Teams (${racing.length})`}>
        {racing.length ? (
          <div className="border-line overflow-x-auto rounded-xl border">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg-sunken/60">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Team
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Captain
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Crew
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Waivers
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Still needs
                  </th>
                </tr>
              </thead>
              <tbody>
                {racing.map((team) => {
                  const gaps = teamGaps(team);
                  return (
                    <tr key={team.id} className="border-line border-t">
                      <td className="px-3 py-2">
                        <Link
                          href={`/admin/dragon-boats/${team.id}`}
                          className="text-lake font-medium hover:underline"
                        >
                          {team.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2">{String(team.captain_name ?? "")}</td>
                      <td className="px-3 py-2">
                        {team.crew}/{CREW_SIZE}
                      </td>
                      <td className="px-3 py-2">
                        {team.waivers}/{String(team.everyone)}
                      </td>
                      <td className="px-3 py-2">{gaps.length ? gaps.join(", ") : "Ready"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-fg-muted text-sm">
            No teams yet. Entries from the website&apos;s dragon boat form appear here.
          </p>
        )}
      </Section>

      <Section title="Add a heat">
        <form action={createHeat} className="grid gap-3 md:grid-cols-5 md:items-end">
          <Back to={here} year={year} />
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
            Round
            <select name="round" className={inputClass}>
              {HEAT_ROUNDS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Starts
            <select name="starts_at" defaultValue="" className={inputClass}>
              <option value="">Not set</option>
              {TIMES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          {(["red_team_id", "black_team_id"] as const).map((name) => (
            <label key={name} className="grid gap-1 text-sm font-medium">
              {name === "red_team_id" ? "Red Dragon" : "Black Dragon"}
              <select name={name} defaultValue="" className={inputClass}>
                <option value="">To be decided</option>
                {racing.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <div className="md:col-span-5">
            <button type="submit" className={primaryButton}>
              Add heat
            </button>
          </div>
        </form>
      </Section>

      <Section title="Heats and results">
        {heats.length ? (
          <ul className="grid gap-2">
            {heats.map((heat) => {
              const winner = heatWinner(heat);
              return (
                <li key={heat.id} className="border-line grid gap-2 rounded-xl border px-4 py-3">
                  <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                    <strong>
                      {FESTIVAL_DAYS.find((d) => d.value === heat.day)?.label} ·{" "}
                      {HEAT_ROUNDS.find((r) => r.value === heat.round)?.label} {heat.heat_number}
                    </strong>
                    {heat.starts_at ? (
                      <span className="text-fg-muted">{clockLabel(heat.starts_at)}</span>
                    ) : null}
                    {winner ? (
                      <span>
                        Won by <strong>{winner === "red" ? heat.red_name : heat.black_name}</strong>
                      </span>
                    ) : null}
                  </div>
                  <form action={saveHeatResult} className="flex flex-wrap items-end gap-3 text-sm">
                    <Back to={here} />
                    <input type="hidden" name="id" value={heat.id} />
                    <label className="grid gap-1">
                      Red: {heat.red_name ?? "TBD"}
                      <input
                        name="red_time"
                        defaultValue={formatRaceTime(heat.red_ms)}
                        placeholder="1:02.35"
                        className={`${inputClass} w-32`}
                      />
                    </label>
                    <label className="grid gap-1">
                      Black: {heat.black_name ?? "TBD"}
                      <input
                        name="black_time"
                        defaultValue={formatRaceTime(heat.black_ms)}
                        placeholder="1:04.10"
                        className={`${inputClass} w-32`}
                      />
                    </label>
                    <button type="submit" className={smallButton}>
                      Save times
                    </button>
                  </form>
                  <form action={deleteHeat}>
                    <Back to={here} />
                    <input type="hidden" name="id" value={heat.id} />
                    <button type="submit" className="text-fg-muted text-xs hover:underline">
                      Delete heat
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-fg-muted text-sm">No heats yet.</p>
        )}
      </Section>

      {table.length ? (
        <Section title="Standings by best time">
          <ol className="grid gap-1 text-sm">
            {table.map((row, index) => (
              <li key={row.teamId}>
                {index + 1}. <strong>{row.name}</strong>, {formatRaceTime(row.best)} ({row.wins} of{" "}
                {row.races} won)
              </li>
            ))}
          </ol>
        </Section>
      ) : null}
    </div>
  );
}
