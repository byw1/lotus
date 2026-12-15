/**
 * npm run db:seed
 *
 * Creates the tables if needed and loads the publicly sourced starting data
 * from src/lib/crm/seed-data.ts into the local D1 database that `next dev`
 * uses (kept in .wrangler/state). Safe to run more than once: records that are
 * already there, edited or not, are left alone.
 *
 * The live database on Cloudflare is seeded from the site itself: sign in to
 * /admin and press "Load the starting data" on the dashboard.
 */
import { getPlatformProxy } from "wrangler";

import { runSeed } from "../src/lib/crm/seed";
import { fromD1, migrate, type D1Like } from "../src/lib/db";

async function main() {
  console.log("Seeding the local D1 database in .wrangler/state…");
  const proxy = await getPlatformProxy<{ DB: D1Like }>({ remoteBindings: false });
  try {
    const db = fromD1(proxy.env.DB);
    await migrate(db);
    console.log("Added:", await runSeed(db));
  } finally {
    await proxy.dispose();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
