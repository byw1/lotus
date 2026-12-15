/**
 * The Worker's entry point (`main` in wrangler.jsonc).
 *
 * It wraps the Next.js app that OpenNext generates (.open-next/worker.js) with
 * an OAuth 2.1 provider, so the back office can be added to Claude as a
 * connector:
 *
 *   /mcp               the MCP server (src/mcp/server.ts), for signed-in tokens only
 *   /oauth/authorize   the consent page (src/mcp/authorize.ts)
 *   /oauth/token, /oauth/register, /.well-known/...  handled by the provider
 *   everything else    the Next.js site, unchanged
 *
 * `scheduled` runs the Cron Triggers in wrangler.jsonc (src/lib/ops/scheduled.ts).
 *
 * Tokens, grants and registered clients live in the OAUTH_KV namespace.
 */
import { OAuthProvider, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore generated at build time by `opennextjs-cloudflare build`
import { default as nextHandler } from "./.open-next/worker.js";
import { hasRole } from "./src/lib/admin/auth";
import { fromD1, migrate, type D1Like, type Db } from "./src/lib/db";
import { scheduled, type OpsEnv } from "./src/lib/ops/scheduled";
import { authorize, SCOPES } from "./src/mcp/authorize";
import { handleMcp } from "./src/mcp/server";

type Env = { DB: D1Like; OAUTH_KV: unknown; OAUTH_PROVIDER: OAuthHelpers };
type Props = { email: string };
/** The slice of the Workers types used here, so this file needs no global Workers typings. */
type Ctx = { waitUntil(promise: Promise<unknown>): void; passThroughOnException(): void };
type Next = { fetch(request: Request, env: unknown, ctx: Ctx): Promise<Response> };

let ready: Promise<Db> | undefined;
function database(env: Env): Promise<Db> {
  ready ??= (async () => {
    const db = fromD1(env.DB);
    await migrate(db);
    return db;
  })().catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

/** Someone whose account was removed from ADMIN_USERS loses Claude access too. */
function stillAnAdmin(email: string): boolean {
  return (process.env.ADMIN_USERS ?? "")
    .split(",")
    .some((entry) => entry.trim().toLowerCase().startsWith(`${email.toLowerCase()}:`));
}

const mcpHandler = {
  async fetch(request: Request, env: Env, ctx: Ctx & { props: Props; auth?: { scope: string[] } }) {
    const email = ctx.props?.email;
    if (!email || !stillAnAdmin(email)) {
      return new Response("This account no longer has access.", { status: 403 });
    }
    const canWrite = (ctx.auth?.scope?.includes("crm:write") ?? false) && hasRole(email, "editor");
    return handleMcp(request, await database(env), email, { canWrite });
  },
};

const defaultHandler = {
  async fetch(request: Request, env: Env, ctx: Ctx) {
    if (new URL(request.url).pathname === "/oauth/authorize") {
      return authorize(request, env.OAUTH_PROVIDER);
    }
    return (nextHandler as Next).fetch(request, env, ctx);
  },
};

/**
 * One provider per origin: the resource identifier has to be the exact URL
 * Claude connects to, and the site answers on both its workers.dev address
 * and, later, the festival's own domain.
 */
const providers = new Map<string, OAuthProvider<Env>>();
function providerFor(request: Request): OAuthProvider<Env> {
  const origin = new URL(request.url).origin;
  let provider = providers.get(origin);
  if (!provider) {
    provider = new OAuthProvider<Env>({
      apiRoute: "/mcp",
      apiHandler: mcpHandler as never,
      defaultHandler: defaultHandler as never,
      authorizeEndpoint: "/oauth/authorize",
      tokenEndpoint: "/oauth/token",
      clientRegistrationEndpoint: "/oauth/register",
      scopesSupported: [...SCOPES, "offline_access"],
      requiredScopes: [...SCOPES],
      resourceMetadata: { resource: `${origin}/mcp`, authorization_servers: [origin] },
      clientIdMetadataDocumentEnabled: true,
    });
    providers.set(origin, provider);
  }
  return provider;
}

const worker = {
  fetch: (request: Request, env: Env, ctx: Ctx) =>
    providerFor(request).fetch(request, env, ctx as never),
  /** Cron Triggers (nightly backup, Monday digest): see src/lib/ops/scheduled.ts. */
  scheduled: (controller: { cron: string; scheduledTime: number }, env: OpsEnv, ctx: Ctx) =>
    scheduled(controller, env, ctx),
};

export default worker;
