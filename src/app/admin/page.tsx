import type { Metadata } from "next";
import Link from "next/link";

import { MoneyCard } from "@/components/admin/money/MoneyCard";
import { ButtonLink, NotConfigured, PageTitle, RecordTable } from "@/components/admin/ui";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import { BOOTH_STATUSES, entities, entityOrder, SPONSOR_STAGES } from "@/lib/crm/entities";
import { dashboard } from "@/lib/crm/repo";
import { formatMoney } from "@/lib/crm/values";
import { getDb } from "@/lib/db";

import { loadStartingData } from "./actions";

export const metadata: Metadata = { title: "Dashboard" };

function today(): string {
  // The festival runs on Los Angeles time; "due today" should too.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

export default async function AdminHome() {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;

  const now = today();
  const data = await dashboard(db, site.year, now);

  return (
    <div className="grid gap-10">
      <PageTitle title={`${site.editionOrdinal} festival, ${site.year}`}>
        <ButtonLink href="/admin/sponsorships/new">Add sponsor</ButtonLink>
        <ButtonLink href="/admin/booths/new" quiet>
          Add booth
        </ButtonLink>
        <ButtonLink href="/admin/tasks/new" quiet>
          Add task
        </ButtonLink>
      </PageTitle>

      {!data.counts.organizations && (
        <section className="grid gap-3 rounded-lg border border-dashed border-current/30 p-5">
          <h2 className="font-semibold">The database is empty</h2>
          <p className="text-fg-muted max-w-prose text-sm">
            Load the starting data: past sponsors and vendors, the board, grant leads and a task
            list, all from public sources, each record citing where it came from. No contact details
            are made up. Running it again never overwrites your edits.
          </p>
          <form action={loadStartingData}>
            <button
              type="submit"
              className="bg-lake-solid hover:bg-lake-deep rounded-full px-5 py-2 text-sm font-medium text-white"
            >
              Load the starting data
            </button>
          </form>
        </section>
      )}

      <section aria-labelledby="money" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 id="money" className="sr-only">
          At a glance
        </h2>
        <Stat
          label="Sponsorship committed (cash)"
          value={formatMoney(data.committedCash) || "$0"}
        />
        <Stat label="Committed in-kind" value={formatMoney(data.committedInKind) || "$0"} />
        <Stat
          label="New website applications"
          value={String(data.newSubmissions)}
          href={data.newSubmissions ? "/admin/submissions?status=new" : undefined}
        />
        <Stat
          label="Organizations on file"
          value={String(data.counts.organizations ?? 0)}
          href="/admin/organizations"
        />
      </section>

      <MoneyCard db={db} year={site.year} today={now} />

      <div className="grid gap-10 xl:grid-cols-2">
        <section aria-labelledby="pipeline" className="grid gap-3">
          <h2 id="pipeline" className="text-xl font-medium">
            Sponsor pipeline, {site.year}{" "}
            <Link
              href="/admin/board/sponsorships"
              className="text-lake text-sm font-normal hover:underline"
            >
              open the board
            </Link>
          </h2>
          <table className="text-sm">
            <tbody>
              {SPONSOR_STAGES.filter((stage) => stage.value !== "past").map((stage) => {
                const row = data.pipeline.find((item) => item.stage === stage.value);
                return (
                  <tr key={stage.value} className="border-line border-t">
                    <th scope="row" className="py-1.5 pr-4 text-left font-normal">
                      <Link
                        className="text-lake hover:underline"
                        href={`/admin/sponsorships?festival_year=${site.year}&stage=${stage.value}`}
                      >
                        {stage.label}
                      </Link>
                    </th>
                    <td className="py-1.5 pr-4 text-right tabular-nums">{row?.count ?? 0}</td>
                    <td className="text-fg-muted py-1.5 text-right tabular-nums">
                      {row ? formatMoney(row.cash + row.inKind) : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-fg-muted text-xs">
            Amounts are cash plus in-kind. Nothing is final until the Recreation and Parks
            Commission approves it.
          </p>
        </section>

        <section aria-labelledby="booths" className="grid gap-3">
          <h2 id="booths" className="text-xl font-medium">
            Booths, {site.year}
          </h2>
          {data.booths.length ? (
            <ul className="grid gap-1 text-sm">
              {data.booths.map((row) => (
                <li key={row.status}>
                  <Link
                    className="text-lake hover:underline"
                    href={`/admin/booths?festival_year=${site.year}&status=${row.status}`}
                  >
                    {BOOTH_STATUSES.find((s) => s.value === row.status)?.label ?? row.status}
                  </Link>
                  : {row.count}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-fg-muted text-sm">
              No {site.year} booths yet. Applications from the website land in the{" "}
              <Link className="text-lake underline" href="/admin/submissions">
                website inbox
              </Link>
              .
            </p>
          )}
        </section>
      </div>

      <section aria-labelledby="deadlines" className="grid gap-3">
        <h2 id="deadlines" className="text-xl font-medium">
          Funding deadlines coming up
        </h2>
        <RecordTable
          entity={entities.grants}
          rows={data.deadlines}
          empty="No open deadlines on file."
        />
      </section>

      <section aria-labelledby="follow" className="grid gap-3">
        <h2 id="follow" className="text-xl font-medium">
          Sponsor follow-ups
        </h2>
        <RecordTable
          entity={entities.sponsorships}
          rows={data.followUps}
          empty="No follow-ups scheduled. Set “Next step due” on a sponsorship."
        />
      </section>

      <section aria-labelledby="todo" className="grid gap-3">
        <h2 id="todo" className="text-xl font-medium">
          Open tasks
        </h2>
        <RecordTable entity={entities.tasks} rows={data.tasks} empty="Nothing to do. Suspicious." />
      </section>

      <section aria-labelledby="all" className="grid gap-2">
        <h2 id="all" className="text-xl font-medium">
          Everything on file
        </h2>
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {entityOrder.map((key) => (
            <li key={key}>
              <Link className="text-lake hover:underline" href={`/admin/${key}`}>
                {entities[key].plural}
              </Link>{" "}
              <span className="text-fg-muted tabular-nums">{data.counts[key] ?? 0}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Stat({ label, value, href }: { label: string; value: string; href?: string }) {
  const body = (
    <>
      <span className="text-fg-muted block text-xs tracking-wide uppercase">{label}</span>
      <span className="font-display block text-3xl tabular-nums">{value}</span>
    </>
  );
  return href ? (
    <Link href={href} className="border-line hover:border-line-strong rounded-xl border p-4">
      {body}
    </Link>
  ) : (
    <div className="border-line rounded-xl border p-4">{body}</div>
  );
}
