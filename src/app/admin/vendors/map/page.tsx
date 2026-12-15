import type { Metadata } from "next";

import { NotConfigured, PageTitle } from "@/components/admin/ui";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import { getDb } from "@/lib/db";
import { mapBooths } from "@/lib/vendors/compliance";
import { boothMapSvg } from "@/lib/vendors/map";

export const metadata: Metadata = { title: "Booth map" };

/** Every numbered space this year, by area, with a key. Prints from the SVG link. */
export default async function BoothMapPage({ searchParams }: PageProps<"/admin/vendors/map">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;

  const params = await searchParams;
  const yearParam = Array.isArray(params.year) ? params.year[0] : params.year;
  const year = yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : site.year;
  const booths = await mapBooths(db, year);
  const svg = boothMapSvg(booths, `${year} Lotus Festival · booth map`);
  const numbered = booths.filter((booth) => booth.booth_number?.trim()).length;
  const seen = new Map<string, number>();
  for (const booth of booths) {
    const number = booth.booth_number?.trim().toUpperCase();
    if (number) seen.set(number, (seen.get(number) ?? 0) + 1);
  }
  const duplicates = [...seen].filter(([, count]) => count > 1).map(([number]) => number);

  return (
    <div className="grid max-w-6xl gap-6">
      <PageTitle title="Booth map">
        <a
          href={`/admin/vendors/map/svg?year=${year}`}
          target="_blank"
          rel="noreferrer"
          className="bg-lake-solid hover:bg-lake-deep rounded-full px-4 py-2 text-sm font-medium text-white"
        >
          Open printable map
        </a>
      </PageTitle>
      <p className="text-fg-muted max-w-3xl text-sm">
        {numbered} of {booths.length} approved or confirmed {year} booths have a number. Set the
        number and size (e.g. 10&apos; × 20&apos;) on each booth&rsquo;s page. This is a schematic
        for check-in and for the City&rsquo;s site plan, not a drawing of the lake.
      </p>
      {duplicates.length ? (
        <p role="alert" className="text-rose-deep text-sm font-medium">
          The same number is on more than one booth: {duplicates.join(", ")}. Fix it before
          printing.
        </p>
      ) : null}
      {/* Generated from our own data with every value escaped (lib/vendors/map.ts). */}
      <div
        className="border-line overflow-x-auto rounded-xl border bg-white p-2"
        dangerouslySetInnerHTML={{ __html: svg.replace(/^<\?xml[^>]*>\s*/, "") }}
      />
    </div>
  );
}
