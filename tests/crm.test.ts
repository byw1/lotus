import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;

import {
  createAdminToken,
  hashPassword,
  verifyAdminToken,
  verifyPassword,
} from "../src/lib/admin/auth";
import { entities } from "../src/lib/crm/entities";
import {
  createRecord,
  dashboard,
  emailList,
  exportCsv,
  getRecord,
  listRecords,
  searchEverything,
  setBoardValue,
  updateRecord,
} from "../src/lib/crm/repo";
import { runSeed } from "../src/lib/crm/seed";
import { seedContacts, seedOrganizations } from "../src/lib/crm/seed-data";
import { addSubmissionToCrm, insertSubmission } from "../src/lib/crm/submissions";
import { csvCell, parseMoney, parseRecord } from "../src/lib/crm/values";
import { getDb, resetDb, type Db } from "../src/lib/db";

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

describe("parseRecord", () => {
  it("validates required fields, money, years and selects", () => {
    const result = parseRecord(
      entities.sponsorships,
      form({ festival_year: "27", level: "gold", amount_cents: "lots" }),
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.ok(result.errors.organization_id);
    assert.ok(result.errors.festival_year);
    assert.ok(result.errors.level);
    assert.ok(result.errors.amount_cents);
  });

  it("stores money in cents and fills select defaults", () => {
    const result = parseRecord(
      entities.sponsorships,
      form({ organization_id: "3", festival_year: "2027", amount_cents: "$10,000" }),
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.values.amount_cents, 1_000_000);
    assert.equal(result.values.stage, "prospect");
    assert.equal(result.values.fee_paid, undefined);
  });

  it("normalizes web addresses and rejects bad emails", () => {
    const ok = parseRecord(entities.organizations, form({ name: "Acme", website: "acme.example" }));
    assert.equal(ok.ok && ok.values.website, "https://acme.example/");
    const bad = parseRecord(entities.organizations, form({ name: "Acme", email: "not-an-email" }));
    assert.equal(bad.ok, false);
  });

  it("parses money strictly", () => {
    assert.equal(parseMoney("5,000.50"), 500_050);
    assert.ok(Number.isNaN(parseMoney("5k")));
  });
});

describe("csvCell", () => {
  it("quotes and defuses spreadsheet formulas", () => {
    assert.equal(csvCell('say "hi", ok'), '"say ""hi"", ok"');
    assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
    assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  });
});

describe("admin auth", () => {
  it("verifies scrypt hashes", () => {
    const hash = hashPassword("correct horse battery");
    assert.equal(verifyPassword("correct horse battery", hash), true);
    assert.equal(verifyPassword("wrong", hash), false);
    assert.equal(verifyPassword("x", "garbage"), false);
  });

  it("signs sessions that expire and that end when the account is removed", () => {
    process.env.ADMIN_SESSION_SECRET = "a".repeat(40);
    process.env.ADMIN_USERS = `board@example.org:${hashPassword("passphrase here")}`;
    const token = createAdminToken("board@example.org")!;
    assert.equal(verifyAdminToken(token), "board@example.org");
    assert.equal(verifyAdminToken(token, Date.now() + 13 * 3600 * 1000), null);
    assert.equal(verifyAdminToken(token.slice(0, -2) + "xx"), null);

    process.env.ADMIN_USERS = `someone-else@example.org:${hashPassword("passphrase here")}`;
    assert.equal(verifyAdminToken(token), null);
    delete process.env.ADMIN_USERS;
    delete process.env.ADMIN_SESSION_SECRET;
  });
});

describe("seed data", () => {
  it("never invents a person's email or phone", () => {
    for (const contact of seedContacts) {
      assert.equal("email" in contact, false, contact.name);
      assert.equal("phone" in contact, false, contact.name);
    }
  });

  it("cites a source for every organization", () => {
    for (const org of seedOrganizations) assert.ok(org.source.length > 10, org.name);
  });
});

describe("the operations database", () => {
  let db: Db;

  before(async () => {
    db = (await getDb())!;
  });
  after(() => resetDb());

  it("seeds once and leaves edited records alone on a second run", async () => {
    const first = await runSeed(db);
    assert.ok(first.organizations > 50);
    assert.ok(first.booths > 60);

    const [ktla] = await listRecords(db, entities.organizations, { q: "KTLA" });
    await updateRecord(db, entities.organizations, Number(ktla.id), {
      notes: "Edited by the board",
    });

    const second = await runSeed(db);
    assert.ok(Object.values(second).every((n) => n === 0));
    const [again] = await listRecords(db, entities.organizations, { q: "KTLA" });
    assert.equal(again.notes, "Edited by the board");
  });

  it("searches by organization name and filters by stage and year", async () => {
    const renewals = await listRecords(db, entities.sponsorships, {
      q: "starbucks",
      filters: { festival_year: "2027", stage: "prospect" },
    });
    assert.equal(renewals.length, 1);
    assert.equal(renewals[0].organization_name, "Starbucks");

    const ignored = await listRecords(db, entities.sponsorships, {
      filters: { stage: "'; DROP TABLE x; --" },
    });
    assert.ok(ignored.length > 0, "an unknown filter value is ignored, not queried");
  });

  it("totals committed sponsorship on the dashboard", async () => {
    const [org] = await listRecords(db, entities.organizations, { q: "East West Bank" });
    await createRecord(db, entities.sponsorships, {
      organization_id: org.id,
      festival_year: 2030,
      level: "red-lotus",
      stage: "approved",
      amount_cents: 1_000_000,
    });
    const data = await dashboard(db, 2030, "2026-12-14");
    assert.equal(data.committedCash, 1_000_000);
  });

  it("turns a website vendor application into an organization, contact and booth", async () => {
    const id = await insertSubmission(db, "vendor", {
      contactName: "Pat Example",
      email: "pat@example.org",
      organization: "Example Lanterns",
      boothType: "artisan",
      productDescription: "Paper lanterns",
      homepage: "",
      startedAt: 1,
    });
    const [stored] = await db.query("SELECT payload FROM submissions WHERE id = $1", [id]);
    assert.equal("homepage" in (stored.payload as object), false, "anti-spam fields are not kept");

    const orgId = await addSubmissionToCrm(db, id, 2027);
    const booths = await db.query("SELECT * FROM booths WHERE organization_id = $1", [orgId]);
    assert.equal(booths.length, 1);
    assert.equal(booths[0].booth_type, "boutique");
    const contacts = await db.query("SELECT * FROM contacts WHERE organization_id = $1", [orgId]);
    assert.equal(contacts[0].email, "pat@example.org");
  });

  it("moves a card only to a stage that exists", async () => {
    const [row] = await listRecords(db, entities.sponsorships, {
      q: "KTLA",
      filters: { festival_year: "2027" },
    });
    const id = Number(row.id);
    assert.equal(await setBoardValue(db, entities.sponsorships, id, "contacted"), true);
    assert.equal((await getRecord(db, entities.sponsorships, id))?.stage, "contacted");
    assert.equal(await setBoardValue(db, entities.sponsorships, id, "nonsense"), false);
    assert.equal(
      await setBoardValue(db, entities.organizations, id, "prospect"),
      false,
      "no board on organizations",
    );
  });

  it("searches across record types", async () => {
    const hits = await searchEverything(db, "Echo Park");
    const kinds = new Set(hits.map((hit) => hit.entity.key));
    assert.ok(kinds.has("organizations"));
    assert.ok(kinds.has("answers"));
  });

  it("builds a de-duplicated email list without do-not-contact people", () => {
    assert.deepEqual(
      emailList([
        { email: "A@example.org" },
        { email: "a@example.org" },
        { email: "b@example.org", do_not_contact: true },
        { email: null },
      ]),
      ["a@example.org"],
    );
  });

  it("exports CSV with readable values", async () => {
    const csv = await exportCsv(db, entities.grants);
    assert.match(csv.split("\r\n")[0], /^id,Program,Funder/);
    assert.match(csv, /Deadline passed/);
  });
});
