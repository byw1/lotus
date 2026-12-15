"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { site } from "@/config/site";
import {
  ADMIN_COOKIE,
  ADMIN_MAX_AGE_SECONDS,
  checkCredentials,
  createAdminToken,
  isAdminConfigured,
  safeNext,
} from "@/lib/admin/auth";
import { requireAdmin, requireRole, RoleError } from "@/lib/admin/session";
import type { Role } from "@/lib/admin/auth";
import { ASK_KINDS, askClaude, type AskKind, type AskResult } from "@/lib/ai/claude";
import { entities, getEntity } from "@/lib/crm/entities";
import {
  createRecord,
  deleteRecord,
  searchEverything,
  setBoardValue,
  updateRecord,
} from "@/lib/crm/repo";
import { mergeRecords } from "@/lib/crm/duplicates";
import { undoBatch, undoChange } from "@/lib/crm/history";
import { planImport, runImport, type ImportPlan } from "@/lib/crm/importer";
import { planRollover, runRollover } from "@/lib/crm/rollover";
import { runSeed } from "@/lib/crm/seed";
import { addSubmissionToCrm } from "@/lib/crm/submissions";
import { parseRecord } from "@/lib/crm/values";
import { getDb } from "@/lib/db";
import { clientKey, limits, rateLimit } from "@/lib/rate-limit";

/**
 * Every write the operations backend can perform.
 *
 * Each action calls `requireAdmin()` itself. Server Actions are POSTs to the
 * page they live on and `proxy.ts` matching does not reliably cover them, so
 * an action that trusted the proxy would be an action with no check at all.
 */

export type AdminFormState = {
  status: "idle" | "error";
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
};

export async function signIn(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  if (!isAdminConfigured()) {
    return {
      status: "error",
      message: "Sign-in is not set up on this server yet. See docs/OPERATIONS.md.",
      values: { email },
    };
  }

  const ip = clientKey(await headers());
  const limited = await rateLimit(`admin-login:${ip}`, limits.previewLogin);
  if (!limited.success) {
    return {
      status: "error",
      message: "Too many attempts. Wait a minute and try again.",
      values: { email },
    };
  }

  const account = checkCredentials(email, password);
  const token = account ? createAdminToken(account) : null;
  if (!token) {
    return {
      status: "error",
      message: "That email and password do not match an account.",
      values: { email },
    };
  }

  const jar = await cookies();
  jar.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_MAX_AGE_SECONDS,
  });
  redirect(safeNext(formData.get("next")));
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
  redirect("/admin/login");
}

/** The signed-in email if the account has at least `role`, otherwise why not. */
async function allowed(role: Role): Promise<string | { denied: string }> {
  try {
    return await requireRole(role);
  } catch (error) {
    if (error instanceof RoleError) return { denied: error.message };
    throw error;
  }
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new Error("The database is not configured.");
  return db;
}

function echo(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$ACTION")) out[key] = value;
  }
  return out;
}

/** Create (id null) or update a record of any entity. Bound on the server. */
export async function saveRecord(
  entityKey: string,
  id: number | null,
  returnTo: string | null,
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const author = await allowed("editor");
  if (typeof author !== "string") return { status: "error", message: author.denied };
  const entity = getEntity(entityKey);
  if (!entity) return { status: "error", message: "Unknown record type." };

  const parsed = parseRecord(entity, formData);
  if (!parsed.ok) {
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      errors: parsed.errors,
      values: echo(formData),
    };
  }

  const db = await dbOrThrow();
  let savedId = id;
  try {
    if (id === null) savedId = await createRecord(db, entity, parsed.values, author);
    else await updateRecord(db, entity, id, parsed.values, author);
  } catch (error) {
    const duplicate = error instanceof Error && /duplicate key|unique/i.test(error.message);
    console.error("[admin] save failed", error);
    return {
      status: "error",
      message: duplicate
        ? `There is already a ${entity.singular.toLowerCase()} with that name.`
        : "That could not be saved. Please try again.",
      values: echo(formData),
    };
  }

  revalidatePath("/admin", "layout");
  redirect(
    returnTo && returnTo.startsWith("/admin") ? returnTo : `/admin/${entity.key}/${savedId}`,
  );
}

export async function removeRecord(entityKey: string, id: number): Promise<void> {
  const author = await allowed("admin");
  if (typeof author !== "string") redirect(`/admin?done=${encodeURIComponent(author.denied)}`);
  const entity = getEntity(entityKey);
  if (!entity) return;
  await deleteRecord(await dbOrThrow(), entity, id, author);
  revalidatePath("/admin", "layout");
  redirect(`/admin/${entity.key}`);
}

export async function addToCrm(submissionId: number): Promise<void> {
  const who = await allowed("editor");
  if (typeof who !== "string") redirect(`/admin?done=${encodeURIComponent(who.denied)}`);
  const orgId = await addSubmissionToCrm(await dbOrThrow(), submissionId, site.year);
  revalidatePath("/admin", "layout");
  redirect(`/admin/${entities.organizations.key}/${orgId}`);
}

/**
 * Load the publicly sourced starting data (src/lib/crm/seed-data.ts). Offered
 * on the dashboard while the database is empty, so a fresh deployment can be
 * filled without a terminal. Idempotent, like `npm run db:seed`.
 */
export async function loadStartingData(): Promise<void> {
  const who = await allowed("admin");
  if (typeof who !== "string") redirect(`/admin?done=${encodeURIComponent(who.denied)}`);
  await runSeed(await dbOrThrow());
  revalidatePath("/admin", "layout");
}

/** One-click stage or status change, from a board column or a record page. */
export async function moveOnBoard(entityKey: string, id: number, value: string): Promise<void> {
  const author = await allowed("editor");
  if (typeof author !== "string") redirect(`/admin?done=${encodeURIComponent(author.denied)}`);
  const entity = getEntity(entityKey);
  if (!entity) return;
  await setBoardValue(await dbOrThrow(), entity, id, value, author);
  revalidatePath("/admin", "layout");
}

/** Log a call, email, meeting or note from an organization's page without leaving it. */
export async function logActivity(
  organizationId: number,
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const author = await allowed("editor");
  if (typeof author !== "string") return { status: "error", message: author.denied };
  const summary = String(formData.get("summary") ?? "").trim();
  const kind = String(formData.get("kind") ?? "note");
  if (!summary) return { status: "error", message: "Write what happened first." };
  if (summary.length > 5000) return { status: "error", message: "That is too long for one entry." };

  const parsed = parseRecord(entities.activities, {
    get: (name: string) =>
      ({
        organization_id: String(organizationId),
        kind,
        summary,
        occurred_on: String(formData.get("occurred_on") ?? ""),
        author,
      })[name] ?? null,
  });
  if (!parsed.ok) return { status: "error", message: Object.values(parsed.errors)[0] };
  await createRecord(await dbOrThrow(), entities.activities, parsed.values, author);
  revalidatePath("/admin", "layout");
  return { status: "idle", message: "Logged." };
}

/** "Ask Claude" on a record page. Returns a draft; never saves or sends anything. */
export async function askClaudeAbout(
  entityKey: string,
  id: number,
  kind: string,
  input: string,
): Promise<AskResult> {
  const who = await allowed("editor");
  if (typeof who !== "string") return { ok: false, message: who.denied };
  if (!(ASK_KINDS as readonly string[]).includes(kind)) {
    return { ok: false, message: "Unknown request." };
  }
  const ip = clientKey(await headers());
  const limited = await rateLimit(`ask-claude:${ip}`, limits.askClaude);
  if (!limited.success) {
    return { ok: false, message: "That is a lot of drafts in a short time. Wait a minute." };
  }
  return askClaude(await dbOrThrow(), entityKey, id, kind as AskKind, String(input ?? ""));
}

export type QuickHit = { href: string; label: string; detail: string; group: string };

/** Search for the command palette (Cmd-K). Read-only. */
export async function quickFind(q: string): Promise<QuickHit[]> {
  await requireAdmin();
  const db = await getDb();
  if (!db) return [];
  const hits = await searchEverything(db, String(q ?? "").slice(0, 200));
  return hits.slice(0, 30).map((hit) => ({
    href: `/admin/${hit.entity.key}/${hit.id}`,
    label: hit.title,
    detail: hit.detail,
    group: hit.entity.plural,
  }));
}

/** Undo one change from the history. Lands back on the record, or the list it was in. */
export async function undoLastChange(changeId: number): Promise<void> {
  const who = await allowed("editor");
  if (typeof who !== "string") redirect(`/admin?done=${encodeURIComponent(who.denied)}`);
  const result = await undoChange(await dbOrThrow(), changeId);
  revalidatePath("/admin", "layout");
  redirect(
    result.ok
      ? `${result.href}?done=${encodeURIComponent(result.message)}`
      : `/admin/history?error=${encodeURIComponent(result.message)}`,
  );
}

export type ImportState = {
  status: "idle" | "checked" | "imported" | "error";
  message?: string;
  csv?: string;
  plan?: ImportPlan;
  batch?: string;
};

/** CSV import, in two steps: "check" shows what would happen, "import" does it. */
export async function importCsv(
  entityKey: string,
  _previous: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const author = await allowed("editor");
  if (typeof author !== "string") return { status: "error", message: author.denied };
  const entity = getEntity(entityKey);
  if (!entity || entity.noCreate) return { status: "error", message: "These can't be imported." };
  const csv = String(formData.get("csv") ?? "");
  if (!csv.trim()) return { status: "error", message: "Paste a CSV or choose a file first." };
  if (csv.length > 2_000_000)
    return { status: "error", message: "That file is too big (2 MB max)." };

  const db = await dbOrThrow();
  const plan = await planImport(db, entity, csv);
  if (!plan.columns.some((column) => column.field)) {
    return {
      status: "error",
      csv,
      message: `None of the column headings match. Use headings like: ${entity.fields
        .filter((field) => !field.readOnly)
        .map((field) => field.label)
        .join(", ")}.`,
    };
  }
  if (formData.get("mode") !== "import") return { status: "checked", csv, plan };

  const { added, batch } = await runImport(db, entity, plan, author);
  revalidatePath("/admin", "layout");
  return {
    status: "imported",
    batch,
    message: `Added ${added} ${added === 1 ? entity.singular.toLowerCase() : entity.plural.toLowerCase()}.`,
  };
}

export async function undoImport(batch: string): Promise<void> {
  const who = await allowed("editor");
  if (typeof who !== "string") redirect(`/admin?done=${encodeURIComponent(who.denied)}`);
  const result = await undoBatch(await dbOrThrow(), batch);
  revalidatePath("/admin", "layout");
  redirect(
    result.ok
      ? `${result.href}?done=${encodeURIComponent(result.message)}`
      : `/admin/history?error=${encodeURIComponent(result.message)}`,
  );
}

/** Merge one record into another, from the duplicates page. */
export async function mergeDuplicate(
  entityKey: string,
  keepId: number,
  dropId: number,
): Promise<void> {
  const author = await allowed("admin");
  if (typeof author !== "string") redirect(`/admin?done=${encodeURIComponent(author.denied)}`);
  const entity = getEntity(entityKey);
  if (!entity) return;
  const merged = await mergeRecords(await dbOrThrow(), entity, keepId, dropId, author);
  revalidatePath("/admin", "layout");
  redirect(
    merged
      ? `/admin/duplicates?done=${encodeURIComponent("Merged. You can undo it from Recent changes.")}`
      : "/admin/duplicates",
  );
}

/** Copy a year's sponsors into next year's pipeline as renewal prospects. */
export async function rolloverYear(from: number): Promise<void> {
  const author = await allowed("admin");
  if (typeof author !== "string") redirect(`/admin?done=${encodeURIComponent(author.denied)}`);
  const db = await dbOrThrow();
  const { batch } = await runRollover(db, await planRollover(db, from), author);
  revalidatePath("/admin", "layout");
  redirect(`/admin/rollover?from=${from}&batch=${encodeURIComponent(batch)}`);
}

/** Save the current list filters to the sidebar, for everyone. */
export async function saveView(href: string, formData: FormData): Promise<void> {
  const author = await allowed("editor");
  if (typeof author !== "string") redirect(`/admin?done=${encodeURIComponent(author.denied)}`);
  const name = String(formData.get("name") ?? "")
    .trim()
    .slice(0, 60);
  if (!name || !/^\/admin\/[a-z-]+\?/.test(href)) return;
  await (
    await dbOrThrow()
  ).query("INSERT INTO saved_views (name, href, author) VALUES ($1, $2, $3)", [
    name,
    href.slice(0, 500),
    author,
  ]);
  revalidatePath("/admin", "layout");
}

export async function deleteView(id: number): Promise<void> {
  const author = await allowed("editor");
  if (typeof author !== "string") return;
  await (await dbOrThrow()).query("DELETE FROM saved_views WHERE id = $1", [id]);
  revalidatePath("/admin", "layout");
}
