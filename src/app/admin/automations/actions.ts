"use server";

import { redirect } from "next/navigation";

import { requireRole, RoleError } from "@/lib/admin/session";
import { getDb } from "@/lib/db";
import { backupToBucket } from "@/lib/ops/backup";
import { backupBucket } from "@/lib/ops/bindings";
import { digestEnvFromProcess, sendDigest } from "@/lib/ops/digest";

/**
 * "Back up now" and "Send the digest now" on /admin/automations. Each checks
 * the session and role itself (see app/admin/actions.ts for why): editors can
 * take a backup, only admins can email the board.
 */

async function role(needed: "editor" | "admin"): Promise<void> {
  try {
    await requireRole(needed);
  } catch (error) {
    if (error instanceof RoleError) back(error.message);
    throw error;
  }
}

const back = (message: string): never =>
  redirect(`/admin/automations?notice=${encodeURIComponent(message)}`);

export async function backUpNow(): Promise<void> {
  await role("editor");
  const db = await getDb();
  const bucket = await backupBucket();
  if (!db || !bucket) back("Backups need the database and the BACKUPS bucket binding.");
  const result = await backupToBucket(db!, bucket!);
  back(`Saved ${result.key}: ${result.tables} tables, ${result.rows} rows.`);
}

export async function sendDigestNow(): Promise<void> {
  await role("admin");
  const db = await getDb();
  if (!db) back("The database is not configured.");
  const result = await sendDigest(db!, digestEnvFromProcess(), { once: false });
  back(
    result.sent
      ? `Digest sent to ${result.recipients} board recipient(s).`
      : `Digest not sent: ${result.reason}.`,
  );
}
