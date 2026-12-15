"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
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

export async function fillTierBenefits(sponsorshipId: number): Promise<void> {
  await requireAdmin();
  await addTierBenefits(await dbOrThrow(), sponsorshipId);
  refresh();
}

export async function addCustomBenefit(sponsorshipId: number, formData: FormData): Promise<void> {
  await requireAdmin();
  const item = text(formData, "item", 200);
  if (!item) return;
  await addBenefit(await dbOrThrow(), sponsorshipId, item, text(formData, "detail"));
  refresh();
}

export async function toggleBenefit(id: number, formData: FormData): Promise<void> {
  await requireAdmin();
  const db = await dbOrThrow();
  if (!(await benefitOwner(db, id))) return;
  await setBenefitDone(
    db,
    id,
    formData.get("done") === "1",
    today(),
    text(formData, "proof", 2000),
  );
  refresh();
}

export async function removeBenefit(id: number): Promise<void> {
  await requireAdmin();
  await deleteBenefit(await dbOrThrow(), id);
  refresh();
}

export async function fillDefaultPacket(grantId: number): Promise<void> {
  await requireAdmin();
  await addDefaultPacket(await dbOrThrow(), grantId);
  refresh();
}

export async function addCustomPacketItem(grantId: number, formData: FormData): Promise<void> {
  await requireAdmin();
  const item = text(formData, "item", 200);
  if (!item) return;
  await addPacketItem(await dbOrThrow(), grantId, item, text(formData, "link", 2000));
  refresh();
}

export async function savePacketItem(id: number, formData: FormData): Promise<void> {
  await requireAdmin();
  const db = await dbOrThrow();
  if (!(await packetItemOwner(db, id))) return;
  await setPacketItem(db, id, formData.get("done") === "on", text(formData, "link", 2000));
  refresh();
}

export async function removePacketItem(id: number): Promise<void> {
  await requireAdmin();
  await deletePacketItem(await dbOrThrow(), id);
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
