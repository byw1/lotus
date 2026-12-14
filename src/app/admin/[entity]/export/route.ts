import { currentAdmin } from "@/lib/admin/session";
import { getEntity } from "@/lib/crm/entities";
import { exportCsv } from "@/lib/crm/repo";
import { getDb } from "@/lib/db";

/** CSV download of one record type, for spreadsheets, mail merges and the City. */
export async function GET(request: Request, ctx: RouteContext<"/admin/[entity]/export">) {
  // Checked here too: the proxy is a convenience, not the boundary.
  if (!(await currentAdmin())) return new Response("Not signed in", { status: 401 });

  const entity = getEntity((await ctx.params).entity);
  if (!entity) return new Response("Not found", { status: 404 });

  const db = await getDb();
  if (!db) return new Response("The database is not configured", { status: 503 });

  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? undefined;
  const filters = Object.fromEntries(
    entity.fields
      .filter((field) => field.filter)
      .map((field) => [field.name, url.searchParams.get(field.name) ?? ""]),
  );

  const date = new Date().toISOString().slice(0, 10);
  return new Response(await exportCsv(db, entity, { q, filters }), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="lotus-${entity.key}-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
