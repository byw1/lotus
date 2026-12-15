import { currentAdmin } from "@/lib/admin/session";
import { getDb } from "@/lib/db";
import { downloadResponse, getDocument, getStore } from "@/lib/documents";

/** Download an attached file. Admins only; always as an attachment. */
export async function GET(_request: Request, context: RouteContext<"/admin/documents/[id]">) {
  if (!(await currentAdmin())) return new Response("Sign in first.", { status: 401 });
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Not found", { status: 404 });

  const db = await getDb();
  const store = await getStore();
  if (!db || !store) return new Response("Not configured", { status: 503 });

  const document = await getDocument(db, id);
  const blob = document ? await store.get(document.storage_key) : null;
  if (!document || !blob) return new Response("Not found", { status: 404 });
  return downloadResponse(document, blob);
}
