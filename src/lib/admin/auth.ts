import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Sign-in for the operations backend at /admin.
 *
 * Unlike the preview gate this IS a security boundary: behind it are names,
 * emails and phone numbers of sponsors, vendors and applicants. So:
 *
 *   - Each person has their own account, so access can be revoked one person
 *     at a time. Accounts live in the `ADMIN_USERS` environment variable as
 *     `email:hash` pairs, with hashes made by `npm run admin:hash`. There is no
 *     user table to leak and no sign-up page to abuse.
 *   - Passwords are scrypt-hashed with a per-password salt and compared in
 *     constant time.
 *   - The session cookie is a signed, expiring token naming the account, and
 *     every request re-checks that the account is still in `ADMIN_USERS` — so
 *     removing someone from the variable signs them out immediately.
 *   - Rotating `ADMIN_SESSION_SECRET` signs everyone out.
 *   - In production there is no fallback for either variable: unconfigured,
 *     nobody gets in.
 *
 * Kept free of Next.js imports so the proxy, the actions and the tests can all
 * use it.
 */

export const ADMIN_COOKIE = "lotus_admin";
export const ADMIN_MAX_AGE_SECONDS = 60 * 60 * 12; // a working day

/**
 * Where to send someone after they sign in. Only paths on this site that are
 * meant to be returned to: the back office, and the page where Claude asks
 * for access to it. Anything else, including `//evil.example`, goes to /admin.
 */
export function safeNext(next: unknown): string {
  if (typeof next !== "string") return "/admin";
  if (!/^\/(admin(\/|$|\?)|oauth\/authorize(\?|$))/.test(next)) return "/admin";
  if (next.includes("//") || next.includes("\\")) return "/admin";
  return next;
}

const DEV_EMAIL = "admin@localhost";
const DEV_PASSWORD = "lotus-admin";

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

export function hashPassword(password: string, salt = randomBytes(16)): string {
  const hash = scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltText, hashText] = stored.split("$");
  if (scheme !== "scrypt" || !saltText || !hashText) return false;
  const expected = Buffer.from(hashText, "base64url");
  const actual = scryptSync(password, Buffer.from(saltText, "base64url"), expected.length, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function isProduction() {
  return process.env.NODE_ENV === "production";
}

/*
 * Development fallbacks live on `globalThis`, not in module scope: Next loads
 * `proxy.ts` and the app as separate module graphs in one process, and a
 * per-module random secret would make every token the app signs look forged
 * to the proxy.
 */
const dev = ((
  globalThis as {
    __lotusAdminDev?: { users?: Map<string, string>; secret?: string; warned?: boolean };
  }
).__lotusAdminDev ??= {});

/** email (lowercase) → password hash. Empty when unconfigured in production. */
export function adminUsers(): Map<string, string> {
  const configured = process.env.ADMIN_USERS?.trim();
  if (configured) {
    const users = new Map<string, string>();
    for (const entry of configured.split(/[,\n]/)) {
      const at = entry.lastIndexOf(":");
      if (at <= 0) continue;
      users.set(entry.slice(0, at).trim().toLowerCase(), entry.slice(at + 1).trim());
    }
    return users;
  }
  if (isProduction()) return new Map();

  if (!dev.warned) {
    dev.warned = true;
    console.warn(
      `[admin] ADMIN_USERS is not set. In development you can sign in at /admin as ` +
        `${DEV_EMAIL} / ${DEV_PASSWORD}. In production there is no fallback.`,
    );
  }
  dev.users ??= new Map([[DEV_EMAIL, hashPassword(DEV_PASSWORD)]]);
  return dev.users;
}

function sessionSecret(): string | null {
  const configured = process.env.ADMIN_SESSION_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (isProduction()) return null;
  dev.secret ??= randomBytes(48).toString("base64url");
  return dev.secret;
}

export function isAdminConfigured(): boolean {
  return adminUsers().size > 0 && sessionSecret() !== null;
}

/** A dummy hash, so a wrong email costs the same time as a wrong password. */
let dummyHash: string | null = null;

export function checkCredentials(email: string, password: string): string | null {
  const normalized = email.trim().toLowerCase();
  const stored = adminUsers().get(normalized);
  const ok = verifyPassword(
    password,
    stored ?? (dummyHash ??= hashPassword("not-a-real-password")),
  );
  return ok && stored ? normalized : null;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createAdminToken(email: string, now = Date.now()): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const expiry = Math.floor(now / 1000) + ADMIN_MAX_AGE_SECONDS;
  const payload = `a1.${Buffer.from(email).toString("base64url")}.${expiry}`;
  return `${payload}.${sign(payload, secret)}`;
}

/** The signed-in account's email, or null. */
export function verifyAdminToken(token: string | undefined, now = Date.now()): string | null {
  if (!token) return null;
  const secret = sessionSecret();
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "a1") return null;
  const payload = parts.slice(0, 3).join(".");
  const expected = Buffer.from(sign(payload, secret));
  const actual = Buffer.from(parts[3]);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  const expiry = Number(parts[2]);
  if (!Number.isFinite(expiry) || expiry * 1000 < now) return null;

  const email = Buffer.from(parts[1], "base64url").toString();
  return adminUsers().has(email) ? email : null;
}

/**
 * What an account may do. Set in `ADMIN_ROLES` as `email:role` pairs, comma
 * or newline separated; anyone signed in who is not listed is an `admin`, so
 * existing accounts keep working unchanged.
 *
 *   - viewer: can look and search, nothing else
 *   - editor: can add, edit, log, import, move stages, undo and ask Claude
 *   - admin:  also delete, merge duplicates, roll over the year, load data
 */
export type Role = "viewer" | "editor" | "admin";
const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2 };

export function roleOf(email: string): Role {
  for (const entry of (process.env.ADMIN_ROLES ?? "").split(/[,\n]/)) {
    const at = entry.lastIndexOf(":");
    if (at <= 0) continue;
    if (entry.slice(0, at).trim().toLowerCase() !== email.toLowerCase()) continue;
    const role = entry
      .slice(at + 1)
      .trim()
      .toLowerCase();
    if (role === "viewer" || role === "editor" || role === "admin") return role;
  }
  return "admin";
}

export function hasRole(email: string, needed: Role): boolean {
  return RANK[roleOf(email)] >= RANK[needed];
}
