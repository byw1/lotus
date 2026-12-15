import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The link a vendor gets by email to their own paperwork page, /vendor/<token>.
 *
 * No account and no password: the link is the credential, like a shared-doc
 * link. So it is signed (HMAC-SHA256), it names exactly one booth, it expires,
 * and it carries the booth's `link_version`, so "Make a new link" on the
 * booth's page kills every link sent before.
 *
 * What it opens is deliberately narrow: that booth's checklist and an upload
 * button. It never shows other vendors, contact details, fees owed by others,
 * or any file's contents.
 *
 * The secret is `VENDOR_LINK_SECRET`, or `ADMIN_SESSION_SECRET` when that is
 * unset (rotating either kills every vendor link). Outside production a random
 * development secret is used.
 */

export const VENDOR_LINK_DAYS = 180;

const dev = ((globalThis as { __lotusVendorLink?: { secret?: string } }).__lotusVendorLink ??= {});

function secret(): string | null {
  for (const name of ["VENDOR_LINK_SECRET", "ADMIN_SESSION_SECRET"]) {
    const value = process.env[name];
    if (value && value.length >= 32) return value;
  }
  if (process.env.NODE_ENV === "production") return null;
  dev.secret ??= randomBytes(48).toString("base64url");
  return dev.secret;
}

function sign(payload: string, key: string): string {
  // Truncated to 128 bits to keep the link short enough to survive email clients.
  return createHmac("sha256", key).update(`vendor:${payload}`).digest("base64url").slice(0, 22);
}

export function createVendorToken(
  boothId: number,
  version: number,
  now = Date.now(),
): string | null {
  const key = secret();
  if (!key) return null;
  const expiry = Math.floor(now / 86_400_000) + VENDOR_LINK_DAYS; // in days
  const payload = `${boothId.toString(36)}.${version.toString(36)}.${expiry.toString(36)}`;
  return `${payload}.${sign(payload, key)}`;
}

export type VendorToken = { boothId: number; version: number; expiresOn: string };

export function verifyVendorToken(token: string, now = Date.now()): VendorToken | null {
  const key = secret();
  if (!key || token.length > 80) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts.slice(0, 3).some((part) => !/^[0-9a-z]+$/.test(part))) {
    return null;
  }
  const payload = parts.slice(0, 3).join(".");
  const expected = Buffer.from(sign(payload, key));
  const actual = Buffer.from(parts[3]);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  const [boothId, version, expiry] = parts.slice(0, 3).map((part) => parseInt(part, 36));
  if (expiry * 86_400_000 < now) return null;
  return {
    boothId,
    version,
    expiresOn: new Date(expiry * 86_400_000).toISOString().slice(0, 10),
  };
}
