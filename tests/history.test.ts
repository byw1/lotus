import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

process.env.SQLITE_PATH = ":memory:";

import { entities } from "../src/lib/crm/entities";
import { listChanges, undoChange } from "../src/lib/crm/history";
import {
  createRecord,
  deleteRecord,
  getRecord,
  setBoardValue,
  updateRecord,
} from "../src/lib/crm/repo";
import { runSeed } from "../src/lib/crm/seed";
import { getDb, resetDb, type Db } from "../src/lib/db";

describe("change history and undo", () => {
  let db: Db;
  before(async () => {
    db = (await getDb())!;
    await runSeed(db);
  });
  after(() => resetDb());

  it("records who changed what, and undoes an edit", async () => {
    const id = await createRecord(
      db,
      entities.organizations,
      { name: "Undo Test Co", kind: "business" },
      "a@example.org",
    );
    await updateRecord(
      db,
      entities.organizations,
      id,
      { name: "Renamed Co", kind: "business" },
      "b@example.org",
    );
    const [latest, created] = await listChanges(db, { table: "organizations", recordId: id });
    assert.equal(latest.action, "update");
    assert.equal(latest.author, "b@example.org");
    assert.deepEqual(JSON.parse(latest.before!), { name: "Undo Test Co" });
    assert.equal(created.action, "create");

    // Only the latest change can be undone.
    assert.equal((await undoChange(db, created.id)).ok, false);
    assert.equal((await undoChange(db, latest.id)).ok, true);
    assert.equal((await getRecord(db, entities.organizations, id))?.name, "Undo Test Co");
    assert.equal((await undoChange(db, latest.id)).ok, false, "not twice");
  });

  it("restores a deleted organization with what was deleted and unlinked with it", async () => {
    const org = await createRecord(db, entities.organizations, {
      name: "Cascade Co",
      kind: "business",
    });
    const sponsorship = await createRecord(db, entities.sponsorships, {
      organization_id: org,
      festival_year: 2027,
      level: "green",
      stage: "prospect",
    });
    await setBoardValue(db, entities.sponsorships, sponsorship, "contacted", "a@example.org");
    const contact = await createRecord(db, entities.contacts, {
      name: "Pat Example",
      organization_id: org,
    });

    await deleteRecord(db, entities.organizations, org, "a@example.org");
    assert.equal(await getRecord(db, entities.sponsorships, sponsorship), null);
    assert.equal((await getRecord(db, entities.contacts, contact))?.organization_id, null);

    const [deletion] = await listChanges(db, { table: "organizations", recordId: org });
    const undone = await undoChange(db, deletion.id);
    assert.equal(undone.ok, true);
    assert.equal((await getRecord(db, entities.organizations, org))?.name, "Cascade Co");
    assert.equal((await getRecord(db, entities.sponsorships, sponsorship))?.stage, "contacted");
    assert.equal(Number((await getRecord(db, entities.contacts, contact))?.organization_id), org);
  });

  it("undoes a create by removing it", async () => {
    const id = await createRecord(db, entities.tasks, {
      title: "Oops task",
      status: "todo",
      area: "general",
    });
    const [created] = await listChanges(db, { table: "tasks", recordId: id });
    assert.equal((await undoChange(db, created.id)).ok, true);
    assert.equal(await getRecord(db, entities.tasks, id), null);
  });
});

describe("CSV import", () => {
  let db: Db;
  before(async () => {
    db = (await getDb())!;
    await runSeed(db);
  });
  after(() => resetDb());

  it("parses quotes, maps headings, flags duplicates and bad rows, and undoes as one", async () => {
    const { parseCsv, planImport, runImport } = await import("../src/lib/crm/importer");
    const { undoBatch } = await import("../src/lib/crm/history");
    assert.deepEqual(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3\n'), [
      ["a", "b, c", 'say "hi"'],
      ["1", "2", "3"],
    ]);

    const csv = [
      "Name,Kind,Website,Ignored column",
      "Import One,Company,example.org,x",
      "Import Two,not-a-kind,,",
      "KTLA,Media,,",
      "Import One,company,,",
    ].join("\n");
    const plan = await planImport(db, entities.organizations, csv);
    assert.equal(plan.columns[3].field, null);
    assert.equal(plan.ready, 1);
    assert.ok(plan.rows[1].errors?.length, "bad kind is an error");
    assert.ok(plan.rows[2].duplicate, "KTLA already exists");
    assert.ok(plan.rows[3].duplicate, "repeated in the file");

    const { added, batch } = await runImport(db, entities.organizations, plan, "a@example.org");
    assert.equal(added, 1);
    const [row] = await db.query("SELECT id FROM organizations WHERE name = 'Import One'");
    assert.ok(row);
    const [change] = await listChanges(db, { table: "organizations", recordId: Number(row.id) });
    assert.equal(change.author, "a@example.org");

    assert.equal((await undoBatch(db, batch)).ok, true);
    assert.equal(
      (await db.query("SELECT id FROM organizations WHERE name = 'Import One'")).length,
      0,
    );
  });
});

describe("duplicates", () => {
  let db: Db;
  before(async () => {
    db = (await getDb())!;
    await runSeed(db);
  });
  after(() => resetDb());

  it("finds look-alike organizations, merges them, and the merge can be undone", async () => {
    const { findDuplicates, mergeRecords, nameKey } = await import("../src/lib/crm/duplicates");
    const { undoChange } = await import("../src/lib/crm/history");
    assert.equal(nameKey("The Echo Park Co., Inc."), nameKey("echo park"));

    const keep = await createRecord(db, entities.organizations, {
      name: "Dup Test Bakery",
      kind: "company",
      tags: "food",
    });
    const drop = await createRecord(db, entities.organizations, {
      name: "Dup Test Bakery, Inc.",
      kind: "company",
      website: "https://dupbakery.example",
      tags: "2023-vendor",
    });
    const booth = await createRecord(db, entities.booths, {
      organization_id: drop,
      festival_year: 2027,
      booth_type: "food",
      status: "applied",
    });
    const pairs = await findDuplicates(db);
    assert.ok(
      pairs.some(
        (pair) => [pair.a.id, pair.b.id].map(Number).sort().join() === [keep, drop].sort().join(),
      ),
    );

    assert.equal(await mergeRecords(db, entities.organizations, keep, drop, "a@example.org"), true);
    const kept = await getRecord(db, entities.organizations, keep);
    assert.equal(kept?.website, "https://dupbakery.example");
    assert.equal(kept?.tags, "food, 2023-vendor");
    assert.equal(Number((await getRecord(db, entities.booths, booth))?.organization_id), keep);
    assert.equal(await getRecord(db, entities.organizations, drop), null);

    const [deletion] = await listChanges(db, { table: "organizations", recordId: drop });
    assert.equal((await undoChange(db, deletion.id)).ok, true);
    assert.equal(Number((await getRecord(db, entities.booths, booth))?.organization_id), drop);
  });
});

describe("year rollover", () => {
  let db: Db;
  before(async () => {
    db = (await getDb())!;
    await runSeed(db);
  });
  after(() => resetDb());

  it("turns a year's sponsors into next year's prospects once, and undoes as one", async () => {
    const { planRollover, runRollover } = await import("../src/lib/crm/rollover");
    const { undoBatch } = await import("../src/lib/crm/history");
    const org = await createRecord(db, entities.organizations, {
      name: "Rollover Co",
      kind: "company",
    });
    await createRecord(db, entities.sponsorships, {
      organization_id: org,
      festival_year: 2040,
      level: "green",
      stage: "paid",
      amount_cents: 500000,
    });
    const plan = await planRollover(db, 2040);
    assert.equal(plan.rows.length, 1);
    const { added, batch } = await runRollover(db, plan, "a@example.org");
    assert.equal(added, 1);
    const [renewal] = await db.query("SELECT * FROM sponsorships WHERE festival_year = 2041");
    assert.equal(renewal.stage, "prospect");
    assert.match(String(renewal.notes), /\$5,000 in 2040/);
    assert.equal((await planRollover(db, 2040)).rows.length, 0, "not twice");
    await undoBatch(db, batch);
    assert.equal(
      (await db.query("SELECT * FROM sponsorships WHERE festival_year = 2041")).length,
      0,
    );
  });
});
