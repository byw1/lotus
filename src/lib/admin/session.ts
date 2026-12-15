import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { ADMIN_COOKIE, verifyAdminToken } from "./auth";

/**
 * The check every admin page and every admin Server Action makes for itself.
 *
 * `proxy.ts` turns signed-out visitors away from /admin early, but Server
 * Actions post to the page they live on and proxy matching does not reliably
 * cover them — so the proxy is a convenience and this is the boundary.
 */
export async function currentAdmin(): Promise<string | null> {
  const jar = await cookies();
  return verifyAdminToken(jar.get(ADMIN_COOKIE)?.value);
}

export async function requireAdmin(): Promise<string> {
  const email = await currentAdmin();
  if (!email) redirect("/admin/login");
  return email;
}
