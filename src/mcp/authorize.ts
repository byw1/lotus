import {
  AuthorizationError,
  CimdFetchError,
  type ConsentDescription,
  type OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";

import { ADMIN_COOKIE, verifyAdminToken } from "@/lib/admin/auth";

/**
 * The page Claude sends a board member to when they add the festival
 * connector: "Allow Claude to use the festival back office?"
 *
 * Sign-in is the back office's own (the `lotus_admin` cookie). Someone not
 * signed in goes to /admin/login and comes straight back here. Consent is
 * asked every time; it is one click, and adding a connector is rare.
 */

export const SCOPES = ["crm:read", "crm:write"] as const;

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function cookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("Cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

const SCOPE_TEXT: Record<string, string> = {
  "crm:read": "Read sponsors, vendors, contacts, grants, tasks and history",
  "crm:write":
    "Add and change records, move stages and log activity (never delete, never send email)",
};

function page(title: string, body: string, status = 200, headers = new Headers()): Response {
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:10vh auto;padding:0 1.5rem;color:#1c2b33}
h1{font-size:1.6rem;line-height:1.2}button{font:inherit;padding:.6rem 1.2rem;border-radius:999px;border:1px solid #1c6e8c;cursor:pointer}
.allow{background:#1c6e8c;color:#fff}.deny{background:#fff;color:#1c6e8c}.note{color:#5a6b73;font-size:.9rem}
label{display:block;margin:.4rem 0}.warn{background:#fff4e5;padding:.75rem 1rem;border-radius:.5rem}</style>
${body}</html>`,
    { status, headers },
  );
}

function consentPage(details: ConsentDescription, handle: string, email: string): string {
  const name = escape(details.clientName);
  const origin = details.clientDomain
    ? `Published by <strong>${escape(details.clientDomain)}</strong>.`
    : "This app registered itself, so its name is not verified.";
  // Offer both, whatever the client asked for: the person decides here.
  const scopes = [...SCOPES]
    .map(
      (scope) =>
        `<label><input type="checkbox" name="scope" value="${escape(scope)}" checked> ${escape(SCOPE_TEXT[scope] ?? scope)}</label>`,
    )
    .join("");
  return `<h1>Allow ${name} to use the Lotus Festival back office?</h1>
<p>${origin} Access goes to <strong>${escape(details.redirectHost)}</strong>, acting as <strong>${escape(email)}</strong>.</p>
${details.redirectIsLoopback ? '<p class="warn"><strong>This sends access to an app on your computer.</strong> Continue only if you just started connecting from it, for example in Claude Code.</p>' : ""}
<form method="post">
<input type="hidden" name="handle" value="${escape(handle)}">
${scopes}
<p><button class="allow" name="decision" value="approve">Allow</button> <button class="deny" name="decision" value="deny">Deny</button></p>
</form>
<p class="note">You can remove access at any time by removing the connector in Claude. Removing your account from ADMIN_USERS also ends it.</p>`;
}

export async function authorize(request: Request, oauth: OAuthHelpers): Promise<Response> {
  const email = verifyAdminToken(cookie(request, ADMIN_COOKIE));
  try {
    if (request.method === "GET") {
      if (!email) {
        const url = new URL(request.url);
        const next = url.pathname + url.search;
        return Response.redirect(
          new URL(`/admin/login?next=${encodeURIComponent(next)}`, url.origin).toString(),
          302,
        );
      }
      const authRequest = await oauth.parseAuthRequest(request);
      const details = await oauth.describeConsent(authRequest);
      const consent = await oauth.beginConsent(authRequest);
      return page(
        "Connect Claude",
        consentPage(details, consent.handle, email),
        200,
        consent.headers,
      );
    }

    if (request.method === "POST") {
      if (!email)
        return page(
          "Signed out",
          "<h1>Your session ended</h1><p>Sign in again and restart connecting from Claude.</p>",
          401,
        );
      const form = await request.formData();
      const handle = String(form.get("handle") ?? "");
      if (form.get("decision") !== "approve") {
        const denied = await oauth.denyConsent(request, handle);
        return new Response(null, { status: 302, headers: denied.headers });
      }
      const scope = form
        .getAll("scope")
        .map(String)
        .filter((value) => (SCOPES as readonly string[]).includes(value));
      const approved = await oauth.approveConsent(request, handle, { scope });
      const { redirectTo } = await oauth.completeAuthorization({
        request: approved.request,
        userId: email,
        metadata: { email },
        scope: approved.request.scope,
        props: { email },
      });
      approved.headers.set("Location", redirectTo);
      return new Response(null, { status: 302, headers: approved.headers });
    }

    return new Response("Method not allowed", { status: 405 });
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) {
      return Response.redirect(error.redirectTo, 302);
    }
    if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
      const message =
        error instanceof AuthorizationError ? error.description : "This app could not be verified.";
      return page(
        "Could not connect",
        `<h1>Could not connect</h1><p>${escape(String(message))}</p><p>Start again from Claude.</p>`,
        400,
      );
    }
    throw error;
  }
}
