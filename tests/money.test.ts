import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

process.env.SQLITE_PATH = ":memory:";

import { entities } from "../src/lib/crm/entities";
import { benefitsForLevel, daysBetween, reminderWindow } from "../src/lib/crm/entities-money";
import {
  acknowledgmentText,
  addBenefit,
  addDefaultPacket,
  addTierBenefits,
  budgetSummary,
  calendarDigest,
  grantCalendar,
  invoiceNumber,
  listBenefits,
  listPacket,
  setBenefitDone,
  sponsorPaperwork,
} from "../src/lib/crm/money";
import { listChanges, undoChange } from "../src/lib/crm/history";
import { createRecord, deleteRecord, listRecords, updateRecord } from "../src/lib/crm/repo";
import { parseRecord } from "../src/lib/crm/values";
import { getDb, resetDb, type Db } from "../src/lib/db";

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

describe("reminder windows", () => {
  it("steps up at 30, 14 and 3 days and stops once past", () => {
    assert.equal(reminderWindow(45), null);
    assert.equal(reminderWindow(30), 30);
    assert.equal(reminderWindow(20), 30);
    assert.equal(reminderWindow(14), 14);
    assert.equal(reminderWindow(4), 14);
    assert.equal(reminderWindow(3), 3);
    assert.equal(reminderWindow(0), 3);
    assert.equal(reminderWindow(-1), null);
    assert.equal(daysBetween("2026-12-15", "2027-01-14"), 30);
  });

  it("reads tier benefits from the sponsor packet config", () => {
    const red = benefitsForLevel("red-lotus");
    assert.ok(red.some((benefit) => benefit.item === "Booth" && benefit.detail?.includes("10'")));
    assert.ok(red.some((benefit) => benefit.item === "A Lotus Festival award"));
    assert.equal(benefitsForLevel("in-kind").length, 0);
  });
});

describe("money", () => {
  let db: Db;
  let orgId: number;
  before(async () => {
    db = (await getDb())!;
    orgId = await createRecord(db, entities.organizations, {
      name: "Test Sponsor Co",
      kind: "company",
    });
  });
  after(() => resetDb());

  it("fills a tier's benefits once, keeps custom ones, and tracks delivery", async () => {
    const id = await createRecord(db, entities.sponsorships, {
      organization_id: orgId,
      festival_year: 2027,
      level: "green-lotus",
      stage: "approved",
      amount_cents: 500_000,
    });
    const added = await addTierBenefits(db, id);
    assert.equal(added, benefitsForLevel("green-lotus").length);
    assert.equal(await addTierBenefits(db, id), 0);
    await addBenefit(db, id, "Logo on T-shirts", null);
    await addBenefit(db, id, "logo on t-shirts", null); // duplicate, ignored
    const benefits = await listBenefits(db, id);
    assert.equal(benefits.length, added + 1);
    await setBenefitDone(db, benefits[0].id, true, "2027-07-11", "photo link");
    const [first] = await listBenefits(db, id);
    assert.equal(first.done, 1);
    assert.equal(first.done_on, "2027-07-11");
    assert.equal(first.proof, "photo link");

    const logged = await db.query<{ action: string; author: string | null; batch: string | null }>(
      "SELECT action, author, batch FROM changes WHERE table_name = 'sponsor_benefits' ORDER BY id",
    );
    assert.equal(logged.filter((change) => change.action === "create").length, added + 1);
    assert.ok(logged.slice(0, added).every((change) => change.batch && change.author === null));
    assert.equal(logged.at(-1)?.action, "update");
  });

  it("refuses an acknowledgment letter until the facts are on file, then writes one", async () => {
    const id = await createRecord(db, entities.sponsorships, {
      organization_id: orgId,
      festival_year: 2027,
      level: "red-lotus",
      amount_cents: 1_000_000,
    });
    let paperwork = (await sponsorPaperwork(db, id))!;
    const missing = acknowledgmentText(paperwork, "Lotus Inc.", "00-0000000");
    assert.equal(missing.ok, false);

    const parsed = parseRecord(
      {
        ...entities.sponsorships,
        fields: entities.sponsorships.fields.filter((f) =>
          ["paid_on", "benefits_value_cents", "benefits_description"].includes(f.name),
        ),
      },
      form({
        paid_on: "2027-05-01",
        benefits_value_cents: "1,500",
        benefits_description: "A booth",
      }),
    );
    assert.ok(parsed.ok);
    if (!parsed.ok) return;
    await updateRecord(db, entities.sponsorships, id, parsed.values);
    paperwork = (await sponsorPaperwork(db, id))!;
    const letter = acknowledgmentText(paperwork, "Lotus Inc.", "00-0000000");
    assert.ok(letter.ok);
    if (!letter.ok) return;
    const text = letter.paragraphs.join("\n");
    assert.match(text, /cash contribution of \$10,000/);
    assert.match(text, /May 1, 2027/);
    assert.match(text, /good-faith estimate of their value is \$1,500/);
    assert.match(text, /limited to .* \$8,500/);
    assert.equal(invoiceNumber(paperwork.sponsorship), `LF-2027-${String(id).padStart(4, "0")}`);

    await updateRecord(db, entities.sponsorships, id, { benefits_value_cents: 0 });
    const none = acknowledgmentText((await sponsorPaperwork(db, id))!, "Lotus Inc.", "00-0000000");
    assert.ok(none.ok && /No goods or services were provided/.test(none.paragraphs.join(" ")));
  });

  it("lists grant deadlines inside 30 days and reports owed, with packet progress", async () => {
    const soon = await createRecord(db, entities.grants, {
      name: "Soon Grant",
      status: "drafting",
      deadline: "2027-01-05",
    });
    await createRecord(db, entities.grants, {
      name: "Far Grant",
      status: "planned",
      deadline: "2027-06-01",
    });
    await createRecord(db, entities.grants, {
      name: "Done Grant",
      status: "submitted",
      deadline: "2027-01-02",
    });
    await createRecord(db, entities.grants, {
      name: "Awarded Grant",
      status: "awarded",
      report_due_on: "2026-12-10",
    });
    assert.equal(await addDefaultPacket(db, soon), (await listPacket(db, soon)).length);
    assert.equal(await addDefaultPacket(db, soon), 0);

    const calendar = await grantCalendar(db, "2026-12-15");
    assert.deepEqual(
      calendar.map((reminder) => [
        reminder.name,
        reminder.kind,
        reminder.daysLeft,
        reminder.window,
      ]),
      [
        ["Awarded Grant", "report", -5, null],
        ["Soon Grant", "deadline", 21, 30],
      ],
    );
    assert.ok(calendar[1].packetTotal > 0);
    assert.match(calendarDigest(calendar, "https://example.org"), /Report overdue by 5 days/);
  });

  it("adds up budget vs actual by category, skipping cancelled lines", async () => {
    const line = (values: Record<string, unknown>) =>
      createRecord(db, entities.budget, { festival_year: 2027, ...values });
    await line({
      description: "Sponsors",
      kind: "income",
      category: "sponsorships",
      budget_cents: 5_000_000,
      actual_cents: 1_000_000,
    });
    await line({
      description: "Stage",
      kind: "expense",
      category: "production",
      budget_cents: 2_000_000,
      actual_cents: 2_500_000,
    });
    await line({
      description: "Dropped",
      kind: "expense",
      category: "production",
      budget_cents: 900_000,
      status: "cancelled",
    });
    const summary = await budgetSummary(db, 2027);
    assert.deepEqual(summary.income, { budget: 5_000_000, actual: 1_000_000 });
    assert.deepEqual(summary.expense, { budget: 2_000_000, actual: 2_500_000 });
    assert.equal(
      (await listRecords(db, entities.budget, { filters: { kind: "expense" } })).length,
      2,
    );
  });

  it("brings back benefits and packet items when a deleted record is restored", async () => {
    const undoLatestDelete = async (table: string, id: number) => {
      const [change] = await listChanges(db, { table, recordId: id, limit: 1 });
      assert.equal(change.action, "delete");
      const result = await undoChange(db, change.id);
      assert.ok(result.ok, result.ok ? "" : result.message);
    };

    const orgId2 = await createRecord(db, entities.organizations, { name: "Undo Sponsor Co" });
    const sponsorship = await createRecord(db, entities.sponsorships, {
      organization_id: orgId2,
      festival_year: 2027,
      level: "red-lotus",
    });
    const count = await addTierBenefits(db, sponsorship);
    assert.ok(count > 0);

    await deleteRecord(db, entities.sponsorships, sponsorship, "a@example.org");
    assert.equal((await listBenefits(db, sponsorship)).length, 0);
    await undoLatestDelete("sponsorships", sponsorship);
    assert.equal((await listBenefits(db, sponsorship)).length, count);

    await deleteRecord(db, entities.organizations, orgId2, "a@example.org");
    assert.equal((await listBenefits(db, sponsorship)).length, 0);
    await undoLatestDelete("organizations", orgId2);
    assert.equal((await listBenefits(db, sponsorship)).length, count);

    const grant = await createRecord(db, entities.grants, { name: "Undo Grant" });
    const items = await addDefaultPacket(db, grant);
    await deleteRecord(db, entities.grants, grant, "a@example.org");
    assert.equal((await listPacket(db, grant)).length, 0);
    await undoLatestDelete("grants", grant);
    assert.equal((await listPacket(db, grant)).length, items);
  });
});
