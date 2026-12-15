"use server";

import { revalidatePath } from "next/cache";

import { RoleError, requireRole } from "@/lib/admin/session";
import { DONE_STATUSES } from "@/lib/crm/entities-vendors";
import { getDb } from "@/lib/db";
import { deleteDocument, getStore } from "@/lib/documents";
import {
  PAPERWORK_DAYS_BEFORE,
  addDays,
  boothChecklist,
  festivalStart,
  getBooth,
  parseRequirementUpdate,
  rotateVendorLink,
  setFestivalStart,
  updateRequirement,
  vendorEmails,
} from "@/lib/vendors/compliance";
import { sendVendorLinkEmail, vendorLinkEmail } from "@/lib/vendors/email";
import { baseUrl } from "@/lib/vendors/base-url";
import { createVendorToken } from "@/lib/vendors/link";

/**
 * Writes for vendor compliance. Each action checks the session itself; see
 * the note at the top of `app/admin/actions.ts`.
 */

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new Error("The database is not configured.");
  return db;
}

/** Save one checklist item: status, expiry, note. */
export async function saveRequirement(requirementId: number, formData: FormData): Promise<void> {
  const reviewer = await requireRole("editor");
  const parsed = parseRequirementUpdate((name) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : null;
  });
  if (!parsed.ok) return;
  await updateRequirement(await dbOrThrow(), requirementId, parsed.value, reviewer);
  revalidatePath("/admin", "layout");
}

export async function removeDocument(documentId: number): Promise<void> {
  await requireRole("editor");
  const store = await getStore();
  if (!store) throw new Error("File storage is not configured.");
  await deleteDocument(await dbOrThrow(), store, documentId);
  revalidatePath("/admin", "layout");
}

export async function saveFestivalStart(year: number, formData: FormData): Promise<void> {
  await requireRole("editor");
  const value = String(formData.get("starts_on") ?? "").trim();
  if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  await setFestivalStart(await dbOrThrow(), year, value || null);
  revalidatePath("/admin", "layout");
}

/** Make a new vendor link; every link sent before stops working. */
export async function newVendorLink(boothId: number): Promise<void> {
  await requireRole("editor");
  await rotateVendorLink(await dbOrThrow(), boothId);
  revalidatePath("/admin", "layout");
}

export type SendLinkState = { status: "idle" | "error" | "sent"; message?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Email a vendor their paperwork link. Only ever runs when a committee member
 * has chosen the address and pressed Send on the booth's page.
 */
export async function emailVendorLink(
  boothId: number,
  _previous: SendLinkState,
  formData: FormData,
): Promise<SendLinkState> {
  try {
    await requireRole("editor");
  } catch (error) {
    if (error instanceof RoleError) return { status: "error", message: error.message };
    throw error;
  }
  const db = await dbOrThrow();
  const booth = await getBooth(db, boothId);
  if (!booth) return { status: "error", message: "That booth is gone." };

  const onFile = await vendorEmails(db, booth.organization_id);
  const picked = String(formData.get("to") ?? "")
    .trim()
    .toLowerCase();
  const typed = String(formData.get("other") ?? "")
    .trim()
    .toLowerCase();
  const to = picked === "other" ? typed : picked;
  if (!to || !EMAIL.test(to)) return { status: "error", message: "Pick or type an email address." };
  if (picked !== "other" && !onFile.includes(to)) {
    return { status: "error", message: "That address is not on file for this vendor." };
  }

  const token = createVendorToken(booth.id, booth.link_version);
  if (!token) return { status: "error", message: "Vendor links are not set up on this server." };

  const [checklist, start] = await Promise.all([
    boothChecklist(db, booth.id),
    festivalStart(db, booth.festival_year),
  ]);
  const message = vendorLinkEmail({
    vendorName: booth.organization_name,
    url: `${await baseUrl()}/vendor/${token}`,
    dueOn: start ? addDays(start.startsOn, -PAPERWORK_DAYS_BEFORE) : null,
    items: checklist
      .filter(
        (item) => !DONE_STATUSES.includes(item.status as never) && item.status !== "submitted",
      )
      .map((item) => item.def?.label ?? item.kind),
  });
  const sent = await sendVendorLinkEmail(to, message);
  if (!sent.ok) return { status: "error", message: "The email did not send. Try again later." };
  return {
    status: "sent",
    message: sent.skipped
      ? `Email is not set up here; the message to ${to} was logged instead.`
      : `Sent to ${to}.`,
  };
}
