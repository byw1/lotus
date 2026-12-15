"use server";

import { redirect } from "next/navigation";

import { requireAdmin } from "@/lib/admin/session";
import { getDb } from "@/lib/db";
import { backupToBucket } from "@/lib/ops/backup";
import { backupBucket } from "@/lib/ops/bindings";
import { digestEnvFromProcess, sendDigest } from "@/lib/ops/digest";

/**
 * "Back up now" and "Send the digest now" on /admin/automations. Each checks
 * the session itself (see app/admin/actions.ts for why).
 */

const back = (message: string): never =>
  redirect(`/admin/automations?notice=${encodeURIComponent(message)}`);

export async function backUpNow(): Promise<void> {
  await requireAdmin();
  const db = await getDb();
  const bucket = await backupBucket();
  if (!db || !bucket) back("Backups need the database and the BACKUPS bucket binding.");
  const result = await backupToBucket(db!, bucket!);
  back(`Saved ${result.key}: ${result.tables} tables, ${result.rows} rows.`);
}

export async function sendDigestNow(): Promise<void> {
  await requireAdmin();
  const db = await getDb();
  if (!db) back("The database is not configured.");
  const result = await sendDigest(db!, digestEnvFromProcess(), { once: false });
  back(
    result.sent
      ? `Digest sent to ${result.recipients} board recipient(s).`
      : `Digest not sent: ${result.reason}.`,
  );
}
