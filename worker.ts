/**
 * The Worker entry point (`main` in wrangler.jsonc). It hands every request
 * to the Next.js app that the OpenNext adapter builds into
 * `.open-next/worker.js`, and adds what that build has no place for: the Cron
 * Triggers (nightly backup, weekly digest) in `src/lib/ops/scheduled.ts`.
 *
 * See OpenNext's "Custom Worker" guide. Wrangler bundles this file on
 * `npm run deploy` / `npm run preview`, after `opennextjs-cloudflare build`
 * has produced the file it imports.
 */

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore `.open-next/worker.js` only exists after `opennextjs-cloudflare build`.
import { default as handler } from "./.open-next/worker.js";

import { scheduled, type OpsEnv } from "./src/lib/ops/scheduled";

type Fetch = (request: Request, env: unknown, ctx: unknown) => Promise<Response>;

const worker = {
  fetch: (handler as { fetch: Fetch }).fetch,
  scheduled: (
    controller: { cron: string; scheduledTime: number },
    env: OpsEnv,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ) => scheduled(controller, env, ctx),
};

export default worker;
