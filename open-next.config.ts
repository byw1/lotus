import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

/**
 * OpenNext adapter settings for Cloudflare Workers.
 *
 * The public pages are prerendered at build time and never revalidated, so
 * they are served straight from the Worker's static assets. /admin is dynamic
 * (it reads the session cookie) and is rendered on every request, so it needs
 * no cache at all.
 */
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
