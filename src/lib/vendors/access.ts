import type { Db } from "@/lib/db";

import { getBooth, type BoothSummary } from "./compliance";
import { verifyVendorToken } from "./link";

/**
 * The booth a vendor link opens, or null: bad signature, expired, or replaced
 * by a newer link from the booth's page.
 */
export async function boothForToken(db: Db, token: string): Promise<BoothSummary | null> {
  const verified = verifyVendorToken(token);
  if (!verified) return null;
  const booth = await getBooth(db, verified.boothId);
  if (!booth || Number(booth.link_version) !== verified.version) return null;
  return booth;
}
