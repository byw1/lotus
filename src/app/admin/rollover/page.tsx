import type { Metadata } from "next";
import Link from "next/link";

import { NotConfigured, PageTitle } from "@/components/admin/ui";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import { planRollover } from "@/lib/crm/rollover";
import { getDb } from "@/lib/db";

import { rolloverYear, undoImport } from "../actions";

export const metadata: Metadata = { title: "Start next year" };

export default async function RolloverPage({ searchParams }: PageProps<"/admin/rollover">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;
  const params = await searchParams;
  const years = (
    await db.query<{ y: number }>(
      "SELECT DISTINCT festival_year AS y FROM sponsorships ORDER BY festival_year DESC",
    )
  ).map((row) => Number(row.y));
  const from = Number(params.from) || years.find((y) => y < site.year) || site.year - 1;
  const plan = await planRollover(db, from);
  const batch = typeof params.batch === "string" ? params.batch : null;

  return (
    <div className="grid max-w-4xl gap-6">
      <div>
        <PageTitle title="Start next year" />
        <p className="text-fg-muted -mt-4 max-w-3xl text-sm">
          Turns everyone who sponsored in one year into a renewal prospect for the next, at the same
          level and with the same board lead, so the new pipeline starts full. Anyone already in
          next year&rsquo;s pipeline is left alone. You can undo it in one click.
        </p>
      </div>

      {batch ? (
        <form action={undoImport.bind(null, batch)} className="flex items-center gap-3 text-sm">
          <span>Done.</span>
          <Link href="/admin/board/sponsorships" className="text-lake underline">
            Open the sponsor pipeline
          </Link>
          <button
            type="submit"
            className="border-line hover:border-line-strong rounded-full border px-3 py-1 text-xs"
          >
            Undo this
          </button>
        </form>
      ) : null}

      <form className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Copy sponsors from
          <select
            name="from"
            defaultValue={String(from)}
            className="border-line rounded-lg border bg-white px-3 py-1.5"
          >
            {[...new Set([from, ...years])].map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="border-line hover:border-line-strong rounded-full border px-4 py-1.5 text-sm"
        >
          Show
        </button>
      </form>

      {plan.rows.length ? (
        <>
          <ul className="border-line divide-line divide-y rounded-xl border text-sm">
            {plan.rows.map((row) => (
              <li key={String(row.id)} className="flex justify-between gap-4 px-4 py-2">
                <span>{String(row.organization_name)}</span>
                <span className="text-fg-muted">{String(row.level ?? "")}</span>
              </li>
            ))}
          </ul>
          <form action={rolloverYear.bind(null, from)}>
            <button
              type="submit"
              className="bg-lake-solid hover:bg-lake-deep rounded-full px-5 py-2 text-sm text-white"
            >
              Add {plan.rows.length} renewal {plan.rows.length === 1 ? "prospect" : "prospects"} to{" "}
              {plan.to}
            </button>
          </form>
        </>
      ) : (
        <p className="text-sm">
          Nobody from {plan.from} to add
          {plan.skipped ? ` (${plan.skipped} already in the ${plan.to} pipeline)` : ""}.
        </p>
      )}
    </div>
  );
}
