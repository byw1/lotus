/**
 * npm run db:seed
 *
 * Creates the tables if needed and loads the publicly sourced starting data
 * from src/lib/crm/seed-data.ts. Safe to run more than once.
 */
import { databaseTarget, getDb, resetDb } from "../src/lib/db";
import { runSeed } from "../src/lib/crm/seed";

async function main() {
  const target = databaseTarget();
  if (!target) {
    console.error("DATABASE_URL is not set. In production there is no local fallback.");
    process.exit(1);
  }
  console.log(
    target.kind === "postgres"
      ? "Seeding Postgres from DATABASE_URL…"
      : `Seeding the local database in ${target.dir}…`,
  );

  const db = await getDb();
  const report = await runSeed(db!);
  console.log("Added:", report);
  await resetDb();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
