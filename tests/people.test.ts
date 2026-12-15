import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

process.env.SQLITE_PATH = ":memory:";

import { entities } from "../src/lib/crm/entities";
import {
  addCrew,
  addHeat,
  addSlot,
  checkInBooth,
  dayBooths,
  findConflicts,
  formatRaceTime,
  gapsBefore,
  groupSlots,
  heatWinner,
  listHeats,
  listSlots,
  logIncident,
  markReminded,
  nowAndNext,
  openIncidents,
  parseRaceTime,
  recordHeatResult,
  remindersDue,
  reminderText,
  resolveIncident,
  setPerformerStatus,
  setSignupStatus,
  shiftSummaries,
  signUpForShift,
  standings,
  teamGaps,
  teamSummaries,
  type Slot,
} from "../src/lib/crm/people";
import { insertSubmission, recordSubmission } from "../src/lib/crm/submissions";
import { listRecords } from "../src/lib/crm/repo";
import { getDb, resetDb, type Db } from "../src/lib/db";

const slot = (over: Partial<Slot>): Slot => ({
  id: 1,
  performer_id: 1,
  performer_name: "A",
  day: "saturday",
  stage: "main",
  starts_at: "12:00",
  minutes: 15,
  notes: null,
  ...over,
});

describe("schedule helpers", () => {
  it("finds overlaps on a stage and one act on two stages", () => {
    const conflicts = findConflicts([
      slot({ id: 1, performer_id: 1, starts_at: "12:00", minutes: 15 }),
      slot({ id: 2, performer_id: 2, starts_at: "12:10", minutes: 10 }),
      slot({ id: 3, performer_id: 2, stage: "children", starts_at: "12:15" }),
      slot({ id: 4, performer_id: 3, starts_at: "12:15" }), // back to back with 1: fine
    ]);
    assert.deepEqual(
      conflicts.map((c) => [c.a.id, c.b.id, c.reason]),
      [
        [1, 2, "overlap on the same stage"],
        [2, 3, "same act on two stages at once"],
        [2, 4, "overlap on the same stage"],
      ],
    );
  });

  it("groups, orders and measures gaps", () => {
    const groups = groupSlots([
      slot({ id: 2, starts_at: "13:00" }),
      slot({ id: 1, starts_at: "12:00", minutes: 30 }),
      slot({ id: 3, day: "sunday" }),
    ]);
    assert.deepEqual(
      groups.map((g) => [g.day, g.stage, g.slots.map((s) => s.id)]),
      [
        ["saturday", "main", [1, 2]],
        ["sunday", "main", [3]],
      ],
    );
    assert.deepEqual(gapsBefore(groups[0].slots), [0, 30]);
  });

  it("knows what is on now and next", () => {
    const slots = [slot({ id: 1, starts_at: "12:00" }), slot({ id: 2, starts_at: "12:30" })];
    const [main, children] = nowAndNext(slots, "saturday", "12:05");
    assert.equal(main.current?.id, 1);
    assert.equal(main.next?.id, 2);
    assert.equal(children.current, null);
    assert.equal(nowAndNext(slots, "saturday", "12:20")[0].current, null);
  });
});

describe("race times", () => {
  it("parses and formats", () => {
    assert.equal(parseRaceTime("1:02.35"), 62_350);
    assert.equal(parseRaceTime("62.3"), 62_300);
    assert.equal(parseRaceTime(""), null);
    assert.ok(Number.isNaN(parseRaceTime("1:75")));
    assert.ok(Number.isNaN(parseRaceTime("fast")));
    assert.equal(formatRaceTime(62_350), "1:02.35");
    assert.equal(formatRaceTime(48_100), "48.10");
  });

  it("names what a crew still needs", () => {
    assert.deepEqual(teamGaps({ crew: 8, waivers: 8, has_drummer: 1, has_steersman: 1 }), []);
    assert.deepEqual(
      teamGaps({ crew: 6, waivers: 5, everyone: 7, has_drummer: 0, has_steersman: 1 }),
      ["2 more crew", "a drummer", "2 waivers"],
    );
  });
});

describe("people and festival day, against SQLite", () => {
  let db: Db;

  before(async () => {
    await resetDb();
    const opened = await getDb();
    assert.ok(opened);
    db = opened;
  });

  after(async () => {
    await resetDb();
  });

  it("registers the new record types", async () => {
    for (const key of [
      "performers",
      "dragon_teams",
      "volunteer_shifts",
      "volunteers",
      "incidents",
    ] as const) {
      assert.ok(entities[key]);
      assert.deepEqual(await listRecords(db, entities[key]), []);
    }
  });

  it("opens records from website forms", async () => {
    const performer = {
      contactName: "Mia Example",
      email: "mia@example.org",
      organization: "Example Dance Troupe",
      performanceType: "dance",
      description: "A fan dance.",
      groupSize: 12,
      durationMinutes: "10",
      availability: ["saturday"],
      microphones: "2",
      pronunciation: "ex-AM-pull",
      homepage: "",
    };
    const id = await insertSubmission(db, "performer", performer);
    const { recordPeopleSubmission } = await import("../src/lib/crm/people");
    await recordPeopleSubmission(db, "performer", performer, id, 2027);
    const [row] = await db.query("SELECT * FROM performers WHERE submission_id = $1", [id]);
    assert.equal(row.name, "Example Dance Troupe");
    assert.equal(row.set_minutes, 10);
    assert.equal(row.microphones, 2);
    assert.equal(row.status, "applied");
    assert.match(String(row.source), /submission #\d+/);

    // recordSubmission does both: the inbox row and the working record.
    assert.equal(
      await recordSubmission("dragon-boat", {
        contactName: "Cap Tain",
        email: "cap@example.org",
        organization: "Paddle Club",
        category: "community",
        crewCount: 4,
        preferredDay: "sunday",
      }),
      true,
    );
    const [team] = await db.query("SELECT * FROM dragon_teams WHERE name = 'Paddle Club'");
    assert.equal(team.captain_email, "cap@example.org");

    assert.equal(
      await recordSubmission("volunteer", {
        contactName: "Val Unteer",
        email: "VAL@example.org",
        shifts: ["sat-morning"],
        hasMinors: true,
      }),
      true,
    );
    const [volunteer] = await db.query("SELECT * FROM volunteers WHERE email = 'val@example.org'");
    assert.equal(volunteer.under_18, 1);
    assert.match(String(volunteer.preferences), /sat-morning/);
  });

  it("schedules only accepted acts, and declining unschedules", async () => {
    const [{ id }] = await db.query<{ id: number }>("SELECT id FROM performers LIMIT 1");
    const input = { performerId: id, day: "saturday", stage: "main", startsAt: "12:00" };
    assert.equal(await addSlot(db, 2027, input), "Only accepted acts can be scheduled.");
    assert.equal(await setPerformerStatus(db, id, "accepted"), true);
    assert.equal(await setPerformerStatus(db, id, "maybe"), false);
    assert.equal(await addSlot(db, 2027, { ...input, stage: "moon" }), "Choose a stage.");
    assert.equal(
      await addSlot(db, 2027, { ...input, minutes: 45 }),
      "A set runs from 5 to 30 minutes.",
    );
    assert.equal(
      await addSlot(db, 2027, { ...input, startsAt: "22:00" }),
      "That set would run past 10 pm.",
    );
    assert.equal(await addSlot(db, 2027, input), null);
    const slots = await listSlots(db, 2027);
    assert.equal(slots.length, 1);
    assert.equal(slots[0].minutes, 10);
    assert.equal(slots[0].pronunciation, "ex-AM-pull");
    await setPerformerStatus(db, id, "declined");
    assert.equal((await listSlots(db, 2027)).length, 0);
  });

  it("tracks crew, waivers, heats and standings", async () => {
    const [{ id: teamA }] = await db.query<{ id: number }>("SELECT id FROM dragon_teams LIMIT 1");
    const [{ id: teamB }] = await db.query<{ id: number }>(
      "INSERT INTO dragon_teams (name, festival_year) VALUES ('Second Crew', 2027) RETURNING id",
    );
    assert.equal(await addCrew(db, teamA, " ", "paddler", false), "Enter a name.");
    assert.equal(await addCrew(db, teamA, "Dee Drummer", "drummer", true), null);
    assert.equal(await addCrew(db, teamA, "Sam Steer", "steersman", false), null);
    const [summary] = (await teamSummaries(db, 2027)).filter((t) => t.id === teamA);
    assert.equal(summary.crew, 2);
    assert.equal(summary.waivers, 1);
    assert.deepEqual(teamGaps(summary), ["6 more crew", "1 waivers"]);

    assert.equal(
      await addHeat(db, 2027, {
        day: "saturday",
        round: "heat",
        startsAt: "10:00",
        red: teamA,
        black: teamA,
      }),
      "A team cannot race itself.",
    );
    assert.equal(
      await addHeat(db, 2027, {
        day: "saturday",
        round: "heat",
        startsAt: "10:00",
        red: teamA,
        black: teamB,
      }),
      null,
    );
    assert.equal(
      await addHeat(db, 2027, {
        day: "saturday",
        round: "final",
        startsAt: null,
        red: teamB,
        black: teamA,
      }),
      null,
    );
    const heats = await listHeats(db, 2027);
    assert.deepEqual(
      heats.map((h) => h.heat_number),
      [1, 2],
    );
    assert.equal(await recordHeatResult(db, heats[0].id, "1:05.00", "1:02.50"), null);
    assert.equal(
      await recordHeatResult(db, heats[1].id, "soon", ""),
      "Enter times like 1:02.35 or 62.35.",
    );
    assert.equal(await recordHeatResult(db, heats[1].id, "59.9", "61"), null);
    const after = await listHeats(db, 2027);
    assert.equal(heatWinner(after[0]), "black");
    assert.deepEqual(
      standings(after).map((s) => [s.name, s.best, s.wins]),
      [
        ["Second Crew", 59_900, 2],
        ["Paddle Club", 61_000, 0],
      ],
    );
  });

  it("signs volunteers up within capacity, checks them in and reminds them once", async () => {
    const [{ id: shift }] = await db.query<{ id: number }>(
      `INSERT INTO volunteer_shifts (festival_year, day, starts_at, ends_at, role, spots, location)
       VALUES (2027, 'saturday', '07:00', '11:00', 'Set-up crew', 2, 'Boathouse') RETURNING id`,
    );
    const [{ id: hidden }] = await db.query<{ id: number }>(
      `INSERT INTO volunteer_shifts (festival_year, day, starts_at, ends_at, role, public)
       VALUES (2027, 'saturday', '11:00', '15:00', 'Cash handling', 0) RETURNING id`,
    );
    const person = (name: string, email: string) => ({ name, email, source: "test" });

    assert.deepEqual(
      await signUpForShift(db, hidden, person("A", "a@example.org"), { publicOnly: true }),
      {
        ok: false,
        message: "That shift is not open for sign-up.",
      },
    );
    const first = await signUpForShift(db, shift, person("Val Unteer", "val@example.org"), {
      publicOnly: true,
    });
    assert.ok(first.ok);
    // The website form already created Val; signing up reuses the record.
    const [{ count }] = await db.query<{ count: number }>(
      "SELECT count(*) AS count FROM volunteers WHERE lower(email) = 'val@example.org'",
    );
    assert.equal(Number(count), 1);
    assert.ok(
      (await signUpForShift(db, shift, person("Val Unteer", "val@example.org"))).ok,
      "twice is fine",
    );
    assert.ok((await signUpForShift(db, shift, person("Bo", "bo@example.org"))).ok);
    assert.deepEqual(await signUpForShift(db, shift, person("Cy", "cy@example.org")), {
      ok: false,
      message: "That shift is full. Please choose another.",
    });

    const [summary] = (await shiftSummaries(db, 2027, { publicOnly: true })).filter(
      (s) => s.id === shift,
    );
    assert.equal(summary.taken, 2);

    const due = await remindersDue(db, 2027, "saturday");
    assert.equal(due.length, 2);
    const text = reminderText(due[0], "Lotus Festival", "team@example.org");
    assert.match(text, /Set-up crew, Saturday 7:00 am to 11:00 am, at Boathouse/);
    await markReminded(db, due[0].signupIds);
    assert.equal((await remindersDue(db, 2027, "saturday")).length, 1);

    const [signup] = await db.query<{ id: number }>("SELECT id FROM volunteer_signups LIMIT 1");
    assert.equal(await setSignupStatus(db, signup.id, "here"), false);
    assert.equal(await setSignupStatus(db, signup.id, "checked-in"), true);
    const [checked] = await db.query("SELECT checked_in_at FROM volunteer_signups WHERE id = $1", [
      signup.id,
    ]);
    assert.ok(checked.checked_in_at);
    const [again] = (await shiftSummaries(db, 2027)).filter((s) => s.id === shift);
    assert.equal(again.checked_in, 1);
  });

  it("checks vendors in and keeps the incident log", async () => {
    const [{ id: org }] = await db.query<{ id: number }>(
      "INSERT INTO organizations (name) VALUES ('Noodle Cart') RETURNING id",
    );
    const [{ id: booth }] = await db.query<{ id: number }>(
      `INSERT INTO booths (organization_id, festival_year, booth_type, status, booth_number)
       VALUES ($1, 2027, 'food', 'confirmed', 'F4') RETURNING id`,
      [org],
    );
    await db.query(
      "INSERT INTO booths (organization_id, festival_year, status) VALUES ($1, 2027, 'applied')",
      [org],
    );
    assert.equal((await dayBooths(db, 2027)).length, 1, "only approved or confirmed booths");
    await checkInBooth(db, booth, "lead@example.org");
    await checkInBooth(db, booth, "lead@example.org"); // twice is fine
    const [checked] = await dayBooths(db, 2027);
    assert.ok(checked.checked_in_at);

    assert.equal(
      await logIncident(db, 2027, { kind: "found", summary: " ", location: null, reportedBy: "x" }),
      "Say what happened.",
    );
    assert.equal(
      await logIncident(db, 2027, {
        kind: "found",
        summary: "Blue umbrella",
        location: "Gate 2",
        reportedBy: "lead@example.org",
      }),
      null,
    );
    const [entry] = await openIncidents(db, 2027);
    assert.equal(entry.status, "open");
    await resolveIncident(db, Number(entry.id), "Owner collected it");
    const [resolved] = await openIncidents(db, 2027);
    assert.equal(resolved.status, "resolved");
    assert.equal(resolved.resolution, "Owner collected it");
  });
});
