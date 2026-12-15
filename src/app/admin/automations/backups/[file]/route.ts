import { currentAdmin } from "@/lib/admin/session";
import { BACKUP_PREFIX } from "@/lib/ops/backup";
import { backupBucket } from "@/lib/ops/bindings";

/** Download one nightly backup (`2026-12-15.sql`). Signed-in admins only. */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/admin/automations/backups/[file]">,
) {
  if (!(await currentAdmin())) return new Response("Not signed in", { status: 401 });

  const file = (await ctx.params).file;
  if (!/^\d{4}-\d{2}-\d{2}\.sql$/.test(file)) return new Response("Not found", { status: 404 });

  const bucket = await backupBucket();
  const object = await bucket?.get(`${BACKUP_PREFIX}${file}`);
  if (!object) return new Response("Not found", { status: 404 });

  return new Response(object.body, {
    headers: {
      "Content-Type": "application/sql; charset=utf-8",
      "Content-Disposition": `attachment; filename="lotus-festival-${file}"`,
      "Cache-Control": "no-store",
    },
  });
}
