import { site } from "@/config/site";
import { currentAdmin } from "@/lib/admin/session";
import { getDb } from "@/lib/db";
import { mapBooths } from "@/lib/vendors/compliance";
import { boothMapSvg } from "@/lib/vendors/map";

/** The booth map as a standalone SVG file: open it and print, or save it. */
export async function GET(request: Request) {
  if (!(await currentAdmin())) return new Response("Sign in first.", { status: 401 });
  const db = await getDb();
  if (!db) return new Response("Not configured", { status: 503 });

  const yearParam = new URL(request.url).searchParams.get("year") ?? "";
  const year = /^\d{4}$/.test(yearParam) ? Number(yearParam) : site.year;
  const booths = await mapBooths(db, year);
  const svg = boothMapSvg(booths, `${year} Lotus Festival · booth map`);
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Disposition": `inline; filename="lotus-booth-map-${year}.svg"`,
      "Cache-Control": "private, no-store",
      // The SVG is ours, but nothing in it needs to run.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
