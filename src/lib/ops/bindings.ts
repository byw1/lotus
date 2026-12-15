import "server-only";

import type { BucketLike } from "./backup";

/** The R2 bucket for backups, when running on Workers (or under `next dev`). */
export async function backupBucket(): Promise<(BucketLike & R2GetLike) | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return ((env as { BACKUPS?: BucketLike & R2GetLike }).BACKUPS ?? null) as
      (BucketLike & R2GetLike) | null;
  } catch {
    return null;
  }
}

export interface R2GetLike {
  get(key: string): Promise<{ body: ReadableStream; size: number } | null>;
}
