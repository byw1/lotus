import { revalidatePath } from "next/cache";

import { hasRole } from "@/lib/admin/auth";
import { currentAdmin } from "@/lib/admin/session";
import { getEntity } from "@/lib/crm/entities";
import { getDb } from "@/lib/db";
import { getStore, saveDocument } from "@/lib/documents";
import { requirementDef } from "@/lib/crm/entities-vendors";
import { attachToRequirement, getRequirement } from "@/lib/vendors/compliance";

/**
 * Upload a file and attach it to a record (any entity), or to one item of a
 * booth's checklist. A route handler rather than a Server Action because
 * Server Action bodies are capped at 1 MB and a scanned permit is not.
 *
 * Form fields: file, record_type, record_id, optional label, optional
 * requirement_id, optional return_to.
 */
export async function POST(request: Request) {
  const admin = await currentAdmin();
  const viaFetch = request.headers.get("x-lotus-fetch") === "1";
  const reply = (status: number, error: string | null, returnTo = "/admin") =>
    viaFetch
      ? Response.json(error ? { error } : { ok: true }, { status })
      : Response.redirect(
          new URL(
            error ? `${returnTo}?upload_error=${encodeURIComponent(error)}` : returnTo,
            request.url,
          ),
          303,
        );

  if (!admin) return reply(401, "Your session has ended. Sign in again.", "/admin/login");
  if (!hasRole(admin, "editor")) {
    return reply(
      403,
      "Your account can look but not change things. Ask an admin for editor access.",
    );
  }
  // Same-origin only: the session cookie is SameSite=strict, and this is the belt to its braces.
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return reply(403, "Refused.");

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return reply(400, "That upload did not arrive whole. Try again.");
  }
  const text = (name: string) => {
    const value = data.get(name);
    return typeof value === "string" ? value : "";
  };
  const returnToRaw = text("return_to");
  const returnTo = returnToRaw.startsWith("/admin/") ? returnToRaw : "/admin";

  const file = data.get("file");
  if (!(file instanceof File) || !file.size) return reply(400, "Choose a file first.", returnTo);

  const db = await getDb();
  const store = await getStore();
  if (!db || !store) return reply(503, "File storage is not configured on this server.", returnTo);

  let recordType = text("record_type");
  let recordId = Number(text("record_id"));
  let label: string | null = text("label") || null;

  const requirementId = Number(text("requirement_id"));
  const requirement =
    Number.isInteger(requirementId) && requirementId > 0
      ? await getRequirement(db, requirementId)
      : null;
  if (text("requirement_id") && !requirement)
    return reply(404, "That checklist item is gone.", returnTo);
  if (requirement) {
    recordType = "booths";
    recordId = requirement.booth_id;
    label ??= requirementDef(requirement.kind)?.label ?? requirement.kind;
  } else if (!getEntity(recordType) || !Number.isInteger(recordId) || recordId <= 0) {
    return reply(400, "Unknown record.", returnTo);
  }

  const saved = await saveDocument(db, store, {
    recordType,
    recordId,
    label,
    file: { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
    uploadedBy: admin,
  });
  if (!saved.ok) return reply(400, saved.error, returnTo);

  // A file the committee uploads itself has, by definition, been seen.
  if (requirement) await attachToRequirement(db, requirement.id, saved.id, "approved");

  revalidatePath("/admin", "layout");
  return reply(200, null, returnTo);
}
