---
name: festival-backoffice
description: Conventions for changing the Lotus Festival back office (/admin, the CRM, the Claude connector at /mcp). Use before adding a record type, field, migration, admin page, server action or MCP tool in this repo.
---

# Working on the festival back office

The back office is `/admin` in this Next.js app, deployed as one Cloudflare
Worker (OpenNext) with a D1 (SQLite) database. Read `docs/OPERATIONS.md` for
what it does and `docs/DEPLOYMENT.md` for how it ships.

## Rules that never bend

- **Never invent contact details.** No made-up names, emails, phone numbers or
  amounts in seed data, tests that look real, prompts or docs. Seed data in
  `src/lib/crm/seed-data.ts` is publicly sourced and every record cites a
  `source`. Use `example.org` / `example.test` in tests.
- **Nothing emails anyone without a person pressing a button.** Claude features
  produce drafts only.
- **Every Server Action checks the account itself** with `allowed(role)` (or
  `requireAdmin()` for read-only work). Proxy matching does not cover actions.
- No Slack, Microsoft 365 or Zeffy integrations.

## Where things go

- **A new record type**: define it in `src/lib/crm/entities-<area>.ts` and
  register it with one line in `entities.ts`. Lists, forms, CSV export and
  import, search, history, the command palette and the MCP tools pick it up
  from the definition.
- **A migration**: append to `src/lib/db/migrations.ts` with the next id in
  your range (shared core 050-059). SQLite only: `INTEGER PRIMARY KEY`, text
  dates and timestamps (`strftime('%Y-%m-%dT%H:%M:%fZ','now')`), integer
  booleans, JSON as text. Never edit a migration that has shipped.
- **Writes** go through `createRecord` / `updateRecord` / `deleteRecord` /
  `setBoardValue` in `src/lib/crm/repo.ts`, passing the author, so they land in
  the change history and can be undone. Bulk writes use `db.batch` and log
  each row to `changes` with a shared `batch` id (see `importer.ts`).
- **A table that points at organizations**: add it to `ORGANIZATION_LINKS` in
  `duplicates.ts` (merges move it) and, if it cascades, to the lists in
  `history.ts` (undoing a delete restores it).
- **Nav**: one `<li>` in `src/app/admin/layout.tsx`.

## D1 limits that bite

- 50 queries per request on the free plan (1,000 on paid); a `db.batch` counts
  as one. Batch anything that loops.
- 100 bound parameters per statement; chunk big `IN (...)` lists.
- Large compound `SELECT ... UNION` is rejected; use scalar subqueries.

## Checks before pushing

```
npm test && npm run lint && npm run typecheck && npm run format:check
npx opennextjs-cloudflare build && npx wrangler deploy --dry-run --outdir /tmp/dry
```

Watch the gzipped size `wrangler deploy --dry-run` prints: 3 MB is the free
plan's limit, 10 MB on Workers Paid.

To try it in the real runtime: `npm run preview`, sign in at `/admin` with an
account from `.dev.vars`, and press "Load the starting data".
