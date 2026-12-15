/**
 * The Worker's Cron Triggers. `worker.ts` at the repo root forwards
 * Cloudflare's `scheduled` event here; the schedules themselves are the
 * `triggers.crons` block in `wrangler.jsonc`, and must match the constants
 * below exactly (Cloudflare passes the matching expression as
 * `controller.cron`).
 *
 * Cron times are UTC. Los Angeles is UTC−8 in winter and UTC−7 in summer, so
 * these land an hour apart across the year in local time.
 *
 * Failures are thrown, not swallowed: an uncaught error marks the invocation
 * failed in Workers Logs, which is what Workers Issues notifications watch
 * (docs/OPERATIONS.md, "Alerts").
 */

import { fromD1, migrate, type D1Like } from "../db";
import { backupToBucket, type BucketLike } from "./backup";
import { sendDigest, type DigestEnv } from "./digest";

/** Every night, 10:00 UTC: 2 a.m. in Los Angeles (3 a.m. in summer). */
export const BACKUP_CRON = "0 10 * * *";
/** Mondays, 15:00 UTC: 7 a.m. in Los Angeles (8 a.m. in summer). */
export const DIGEST_CRON = "0 15 * * 1";

export type OpsEnv = DigestEnv & {
  DB?: D1Like;
  /** R2 bucket for database backups. */
  BACKUPS?: BucketLike;
};

type Controller = { cron: string; scheduledTime: number };
type Context = { waitUntil(promise: Promise<unknown>): void };

export async function runBackup(env: OpsEnv, now: Date) {
  if (!env.DB) throw new Error("Backup skipped: no DB binding");
  if (!env.BACKUPS) throw new Error("Backup skipped: no BACKUPS bucket binding");
  const result = await backupToBucket(fromD1(env.DB), env.BACKUPS, now);
  console.log(
    `Backup written to ${result.key}: ${result.tables} tables, ${result.rows} rows, ${result.bytes} bytes` +
      (result.pruned.length ? `; pruned ${result.pruned.join(", ")}` : ""),
  );
  return result;
}

export async function runDigest(env: OpsEnv, now: Date) {
  if (!env.DB) throw new Error("Digest skipped: no DB binding");
  const db = fromD1(env.DB);
  await migrate(db);
  const result = await sendDigest(db, env, { now });
  if (result.sent) {
    console.log(`Weekly digest sent to ${result.recipients} recipient(s), id ${result.id ?? "?"}`);
  } else if (result.reason.startsWith("Resend")) {
    throw new Error(`Weekly digest failed: ${result.reason}`);
  } else {
    // Not configured yet. Worth a line in the logs, not an alert.
    console.warn(`Weekly digest not sent: ${result.reason}`);
  }
  return result;
}

export async function scheduled(controller: Controller, env: OpsEnv, ctx: Context): Promise<void> {
  const now = new Date(controller.scheduledTime || Date.now());
  const job =
    controller.cron === BACKUP_CRON
      ? runBackup(env, now)
      : controller.cron === DIGEST_CRON
        ? runDigest(env, now)
        : Promise.reject(new Error(`No job for cron "${controller.cron}"`));
  ctx.waitUntil(job);
  await job;
}
