import { DONE_STATUSES } from "@/lib/crm/entities-vendors";
import { requirementDef } from "@/lib/crm/entities-vendors";
import { getDb } from "@/lib/db";
import { getStore, saveDocument } from "@/lib/documents";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { boothForToken } from "@/lib/vendors/access";
import { attachToRequirement, getRequirement } from "@/lib/vendors/compliance";

/**
 * A vendor uploads a file for one item of their checklist, from the page
 * their emailed link opens. The link is the credential; see
 * `lib/vendors/link.ts`. Form fields: file, requirement_id.
 */
export async function POST(request: Request, context: RouteContext<"/vendor/[token]/upload">) {
  const { token } = await context.params;
  const viaFetch = request.headers.get("x-lotus-fetch") === "1";
  const page = `/vendor/${encodeURIComponent(token)}`;
  const reply = (status: number, error: string | null) =>
    viaFetch
      ? Response.json(error ? { error } : { ok: true }, { status })
      : Response.redirect(
          new URL(
            error ? `${page}?error=${encodeURIComponent(error)}` : `${page}?sent=1`,
            request.url,
          ),
          303,
        );

  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return reply(403, "Refused.");

  const limited = await rateLimit(`vendor-upload:${clientKey(request.headers)}`, {
    limit: 30,
    windowMs: 10 * 60_000,
  });
  if (!limited.success) return reply(429, "Too many uploads at once. Wait a few minutes.");

  const db = await getDb();
  const store = await getStore();
  if (!db || !store)
    return reply(503, "Uploads are not available right now. Email the file to us instead.");

  const booth = await boothForToken(db, token);
  if (!booth)
    return reply(404, "This link has expired or been replaced. Ask the festival for a new one.");

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return reply(400, "That upload did not arrive whole. Try again.");
  }
  const file = data.get("file");
  if (!(file instanceof File) || !file.size) return reply(400, "Choose a file first.");

  const requirement = await getRequirement(db, Number(data.get("requirement_id")));
  if (!requirement || requirement.booth_id !== booth.id)
    return reply(404, "That item is not on your checklist.");
  if (DONE_STATUSES.includes(requirement.status as never)) {
    return reply(409, "We already have this one. Email us if it needs changing.");
  }

  const saved = await saveDocument(db, store, {
    recordType: "booths",
    recordId: booth.id,
    label: requirementDef(requirement.kind)?.label ?? requirement.kind,
    file: { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
    uploadedBy: "vendor (self-serve link)",
  });
  if (!saved.ok) return reply(400, saved.error);
  await attachToRequirement(db, requirement.id, saved.id, "submitted");
  return reply(200, null);
}
