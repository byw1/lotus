"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { site } from "@/config/site";
import { requireAdmin, requireRole, RoleError } from "@/lib/admin/session";
import {
  addBenefit,
  addDefaultPacket,
  addPacketItem,
  addTierBenefits,
  benefitOwner,
  calendarDigest,
  deleteBenefit,
  deletePacketItem,
  grantCalendar,
  packetItemOwner,
  setBenefitDone,
  setPacketItem,
} from "@/lib/crm/money";
import { getDb } from "@/lib/db";
import { sendAdminNote } from "@/lib/email";

/**
 * Writes for sponsor benefit checklists, grant packets and grant reminders.
 * Each action checks the session itself; see the note in `actions.ts`.
 */

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new Error("The database is not configured.");
  return db;
}

function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

function text(formData: FormData, name: string, max = 500): string | null {
  const value = String(formData.get(name) ?? "").trim();
  return value ? value.slice(0, max) : null;
}

const refresh = () => revalidatePath("/admin", "layout");

/** The signed-in email if they may edit; otherwise back to the dashboard with why. */
async function editor(): Promise<string> {
  try {
    return await requireRole("editor");
  } catch (error) {
    if (error instanceof RoleError) redirect(`/admin?done=${encodeURIComponent(error.message)}`);
    throw error;
  }
}

export async function fillTierBenefits(sponsorshipId: number): Promise<void> {
  const author = await editor();
  await addTierBenefits(await dbOrThrow(), sponsorshipId, author);
  refresh();
}

export async function addCustomBenefit(sponsorshipId: number, formData: FormData): Promise<void> {
  const author = await editor();
  const item = text(formData, "item", 200);
  if (!item) return;
  await addBenefit(await dbOrThrow(), sponsorshipId, item, text(formData, "detail"), author);
  refresh();
}

export async function toggleBenefit(id: number, formData: FormData): Promise<void> {
  const author = await editor();
  const db = await dbOrThrow();
  if (!(await benefitOwner(db, id))) return;
  await setBenefitDone(
    db,
    id,
    formData.get("done") === "1",
    today(),
    text(formData, "proof", 2000),
    author,
  );
  refresh();
}

export async function removeBenefit(id: number): Promise<void> {
  const author = await editor();
  await deleteBenefit(await dbOrThrow(), id, author);
  refresh();
}

export async function fillDefaultPacket(grantId: number): Promise<void> {
  const author = await editor();
  await addDefaultPacket(await dbOrThrow(), grantId, author);
  refresh();
}

export async function addCustomPacketItem(grantId: number, formData: FormData): Promise<void> {
  const author = await editor();
  const item = text(formData, "item", 200);
  if (!item) return;
  await addPacketItem(await dbOrThrow(), grantId, item, text(formData, "link", 2000), author);
  refresh();
}

export async function savePacketItem(id: number, formData: FormData): Promise<void> {
  const author = await editor();
  const db = await dbOrThrow();
  if (!(await packetItemOwner(db, id))) return;
  await setPacketItem(db, id, formData.get("done") === "on", text(formData, "link", 2000), author);
  refresh();
}

export async function removePacketItem(id: number): Promise<void> {
  const author = await editor();
  await deletePacketItem(await dbOrThrow(), id, author);
  refresh();
}

/**
 * Email the grant calendar to the signed-in board member, and only to them.
 * Sent when they press the button; nothing here sends on a schedule.
 */
export async function emailGrantReminders(): Promise<void> {
  const admin = await requireAdmin();
  const reminders = await grantCalendar(await dbOrThrow(), today());
  const result = await sendAdminNote(
    admin,
    `Grant reminders: ${reminders.length} in the next 30 days`,
    calendarDigest(reminders, site.url),
  );
  redirect(`/admin/money?emailed=${result.ok ? (result.skipped ? "logged" : "sent") : "failed"}`);
}
