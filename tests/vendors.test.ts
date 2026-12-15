import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { requirementsFor } from "../src/lib/crm/entities-vendors";
import { openSqlite, migrate, splitStatements, type Db } from "../src/lib/db";
import { migrations } from "../src/lib/db/migrations";
import {
  checkUpload,
  deleteDocument,
  listDocuments,
  memoryStore,
  safeFilename,
  saveDocument,
} from "../src/lib/documents";
import {
  addDays,
  attachToRequirement,
  boothChecklist,
  daysBetween,
  festivalStart,
  festivalToday,
  mapBooths,
  missingDocuments,
  rotateVendorLink,
  setFestivalStart,
  updateRequirement,
} from "../src/lib/vendors/compliance";
import { boothForToken } from "../src/lib/vendors/access";
import { createVendorToken, verifyVendorToken } from "../src/lib/vendors/link";
import { boothMapSvg, compareBoothNumbers, sizeUnits } from "../src/lib/vendors/map";

const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

/** A database migrated up to (not including) the given migration. */
async function dbBefore(id: string): Promise<Db> {
  const db = await openSqlite(":memory:");
  await db.query("CREATE TABLE schema_migrations (id text PRIMARY KEY, applied_at text)");
  for (const migration of migrations) {
    if (migration.id === id) break;
    await db.batch([
      ...splitStatements(migration.sql).map((text) => ({ text })),
      { text: "INSERT INTO schema_migrations (id) VALUES ($1)", params: [migration.id] },
    ]);
  }
  return db;
}

async function org(db: Db, name: string, email: string | null = null): Promise<number> {
  const [row] = await db.query<{ id: number }>(
    "INSERT INTO organizations (name, email) VALUES ($1, $2) RETURNING id",
    [name, email],
  );
  return row.id;
}

async function booth(
  db: Db,
  orgId: number,
  type: string,
  extra: Record<string, unknown> = {},
): Promise<number> {
  const columns = ["organization_id", "festival_year", "booth_type", ...Object.keys(extra)];
  const values = [orgId, 2027, type, ...Object.values(extra)];
  const [row] = await db.query<{ id: number }>(
    `INSERT INTO booths (${columns.join(", ")}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
    values,
  );
  return row.id;
}

describe("the compliance migration", () => {
  it("turns the old yes/no columns into checklist items without losing a yes", async () => {
    const db = await dbBefore("010_vendor_compliance");
    const food = await booth(db, await org(db, "Noodle Cart"), "food", {
      health_permit: 1,
      fee_paid: 1,
    });
    const shop = await booth(db, await org(db, "Paper Lanterns"), "boutique", { insurance: 1 });
    // A yes on a column that does not apply to the booth type is still kept.
    const community = await booth(db, await org(db, "Library"), "community", { health_permit: 1 });
    await migrate(db);

    const status = async (boothId: number) =>
      Object.fromEntries(
        (
          await db.query<{ kind: string; status: string }>(
            "SELECT kind, status FROM booth_requirements WHERE booth_id = $1",
            [boothId],
          )
        ).map((row) => [row.kind, row.status]),
      );
    assert.deepEqual(await status(food), {
      food_facility: "approved",
      fire: "missing",
      sellers_permit: "missing",
      insurance: "missing",
      fee: "approved",
    });
    assert.deepEqual(await status(shop), {
      sellers_permit: "missing",
      insurance: "approved",
      fee: "missing",
    });
    assert.equal((await status(community)).food_facility, "approved");
    await db.close();
  });
});

describe("documents", () => {
  it("accepts PDFs and photos whose bytes match, and nothing else", () => {
    assert.equal(checkUpload("permit.pdf", 2000, PDF).ok, true);
    assert.equal(checkUpload("photo.PNG", 2000, PNG).ok, true);
    assert.equal(checkUpload("permit.pdf", 2000, PNG).ok, false, "a PNG named .pdf");
    assert.equal(checkUpload("page.html", 2000, PDF).ok, false);
    assert.equal(checkUpload("drawing.svg", 2000, PDF).ok, false);
    assert.equal(checkUpload("big.pdf", 11 * 1024 * 1024, PDF).ok, false);
    assert.equal(checkUpload("empty.pdf", 0, PDF).ok, false);
  });

  it("keeps file names harmless", () => {
    assert.equal(safeFilename("../../etc/passwd"), "passwd");
    assert.equal(safeFilename('C:\\Users\\me\\"inv<o>ice".pdf'), "invoice.pdf");
    assert.equal(safeFilename(".."), "document");
  });
});

describe("vendor links", () => {
  before(() => {
    process.env.VENDOR_LINK_SECRET = "v".repeat(40);
  });
  after(() => {
    delete process.env.VENDOR_LINK_SECRET;
  });

  it("names one booth, expires, and refuses tampering", () => {
    const token = createVendorToken(42, 3)!;
    assert.deepEqual(
      { ...verifyVendorToken(token)!, expiresOn: undefined },
      { boothId: 42, version: 3, expiresOn: undefined },
    );
    assert.equal(verifyVendorToken(token, Date.now() + 200 * 86_400_000), null);
    const [, version, expiry, signature] = token.split(".");
    assert.equal(
      verifyVendorToken([(43).toString(36), version, expiry, signature].join(".")),
      null,
    );
    assert.equal(verifyVendorToken("not-a-token"), null);
  });
});

describe("the checklist, missing documents and the map", () => {
  let db: Db;
  let food: number;
  let shop: number;
  const store = memoryStore();

  before(async () => {
    process.env.VENDOR_LINK_SECRET = "v".repeat(40);
    db = await openSqlite(":memory:");
    await migrate(db);
    food = await booth(db, await org(db, "Dumpling House", "hello@dumplings.example"), "food", {
      status: "confirmed",
      booth_number: "F2",
    });
    shop = await booth(db, await org(db, "Kite Shop"), "boutique", {
      status: "approved",
      booth_number: "B10",
      booth_size: "10' × 20'",
    });
    await booth(db, await org(db, "Still Applying"), "boutique", { status: "applied" });
  });
  after(async () => {
    delete process.env.VENDOR_LINK_SECRET;
    await db.close();
  });

  it("creates the items each booth type needs", async () => {
    assert.deepEqual(
      (await boothChecklist(db, food)).map((item) => item.kind),
      requirementsFor("food").map((def) => def.kind),
    );
    assert.deepEqual(
      (await boothChecklist(db, shop)).map((item) => item.kind),
      ["sellers_permit", "insurance", "fee"],
    );
  });

  it("counts down from a date the committee sets, never a guessed one", async () => {
    assert.equal(await festivalStart(db, 2027), null);
    await setFestivalStart(db, 2027, "2027-07-10");
    assert.deepEqual(await festivalStart(db, 2027), { startsOn: "2027-07-10", from: "admin" });
    assert.equal(addDays("2027-07-10", -30), "2027-06-10");
    assert.equal(daysBetween("2027-06-01", "2027-06-10"), 9);
    assert.match(festivalToday(new Date("2027-01-01T05:00:00Z")), /^2026-12-31$/);
  });

  it("lists approved and confirmed booths with what they still owe", async () => {
    let list = await missingDocuments(db, 2027, "2027-07-10", "2027-05-01");
    assert.deepEqual(
      list.map((row) => row.organizationName),
      ["Dumpling House", "Kite Shop"],
    );
    assert.equal(list[0].email, "hello@dumplings.example");

    // Everything in for the kite shop, but the insurance lapses mid-festival.
    for (const item of await boothChecklist(db, shop)) {
      await updateRequirement(
        db,
        item.id,
        {
          status: "approved",
          expires_on: item.kind === "insurance" ? "2027-07-10" : null,
          notes: null,
        },
        "board@example.org",
      );
    }
    list = await missingDocuments(db, 2027, "2027-07-10", "2027-05-01");
    const kite = list.find((row) => row.organizationName === "Kite Shop")!;
    assert.deepEqual(
      kite.problems.map((problem) => problem.kind),
      ["insurance"],
    );
    assert.match(kite.problems[0].reason, /before the festival ends/);
  });

  it("stores a vendor's upload, files it for review, and deletes it cleanly", async () => {
    const [permit] = await boothChecklist(db, food);
    const saved = await saveDocument(db, store, {
      recordType: "booths",
      recordId: food,
      label: "permit",
      file: { name: "permit.pdf", bytes: PDF },
      uploadedBy: "vendor",
    });
    assert.ok(saved.ok);
    if (!saved.ok) return;
    await attachToRequirement(db, permit.id, saved.id);
    const [after] = await boothChecklist(db, food);
    assert.equal(after.status, "submitted");
    assert.equal(after.document_name, "permit.pdf");

    const waiting = await missingDocuments(db, 2027, "2027-07-10", "2027-05-01");
    const dumplings = waiting.find((row) => row.boothId === food)!;
    assert.equal(dumplings.problems[0].waitingOn, "committee");

    await deleteDocument(db, store, saved.id);
    assert.equal(store.size(), 0);
    assert.equal((await listDocuments(db, "booths", food)).length, 0);
    assert.equal((await boothChecklist(db, food))[0].document_id, null);
  });

  it("opens a booth from its link until a new link replaces it", async () => {
    const token = createVendorToken(food, 1)!;
    assert.equal((await boothForToken(db, token))?.id, food);
    await rotateVendorLink(db, food);
    assert.equal(await boothForToken(db, token), null);
    assert.equal((await boothForToken(db, createVendorToken(food, 2)!))?.id, food);
  });

  it("draws numbered spaces and a key, escaping names", async () => {
    await db.query("UPDATE organizations SET name = $1 WHERE name = 'Kite Shop'", ["Kites & <Co>"]);
    const booths = await mapBooths(db, 2027);
    assert.equal(booths.length, 2);
    const svg = boothMapSvg(booths, "2027 map");
    assert.match(svg, /<svg /);
    assert.match(svg, />F2</);
    assert.match(svg, /Kites &amp; &lt;Co&gt;/);
    assert.doesNotMatch(svg, /<Co>/);
    assert.equal(sizeUnits("10' × 20'"), 2);
    assert.equal(sizeUnits(null), 1);
    assert.ok(compareBoothNumbers("A2", "A10") < 0);
  });
});

describe("documents and checklists through merge, delete and undo", () => {
  let db: Db;
  const store = memoryStore();

  before(async () => {
    db = await openSqlite(":memory:");
    await migrate(db);
  });
  after(() => db.close());

  it("moves files with a merged organization, and back on undo", async () => {
    const { mergeRecords } = await import("../src/lib/crm/duplicates");
    const { listChanges, undoChange } = await import("../src/lib/crm/history");
    const { entities } = await import("../src/lib/crm/entities");
    const keep = await org(db, "Merge Keep Bakery");
    const drop = await org(db, "Merge Keep Bakery, Inc.");
    const saved = await saveDocument(db, store, {
      recordType: "organizations",
      recordId: drop,
      file: { name: "agreement.pdf", bytes: PDF },
    });
    assert.ok(saved.ok);

    assert.equal(await mergeRecords(db, entities.organizations, keep, drop, "a@example.org"), true);
    assert.equal((await listDocuments(db, "organizations", keep)).length, 1);

    const [deletion] = await listChanges(db, { table: "organizations", recordId: drop });
    assert.equal((await undoChange(db, deletion.id)).ok, true);
    assert.equal((await listDocuments(db, "organizations", drop)).length, 1);
    assert.equal((await listDocuments(db, "organizations", keep)).length, 0);
  });

  it("brings a booth's checklist back when its deletion is undone", async () => {
    const { deleteRecord } = await import("../src/lib/crm/repo");
    const { listChanges, undoChange } = await import("../src/lib/crm/history");
    const { entities } = await import("../src/lib/crm/entities");
    const orgId = await org(db, "Undo Noodles");
    const boothId = await booth(db, orgId, "food");
    const status = async () =>
      (await boothChecklist(db, boothId)).map((item) => `${item.kind}:${item.status}`);
    const [permit] = await boothChecklist(db, boothId);
    await updateRequirement(
      db,
      permit.id,
      { status: "approved", expires_on: "2027-08-01", notes: null },
      "a@example.org",
    );
    const wanted = await status();

    // A single booth.
    await deleteRecord(db, entities.booths, boothId, "a@example.org");
    let [deletion] = await listChanges(db, { table: "booths", recordId: boothId });
    assert.equal((await undoChange(db, deletion.id)).ok, true);
    assert.deepEqual(await status(), wanted);

    // The whole organization, booths and all.
    await deleteRecord(db, entities.organizations, orgId, "a@example.org");
    [deletion] = await listChanges(db, { table: "organizations", recordId: orgId });
    assert.equal((await undoChange(db, deletion.id)).ok, true);
    assert.deepEqual(await status(), wanted);
  });
});
