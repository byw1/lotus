import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { openSqlite, migrate, type Db } from "../src/lib/db";
import {
  backupKey,
  backupToBucket,
  dumpDatabase,
  keysToPrune,
  sqlLiteral,
  type BucketLike,
} from "../src/lib/ops/backup";
import {
  calendarEvents,
  foldLine,
  icsText,
  renderCalendar,
  tokenMatches,
} from "../src/lib/ops/calendar";
import { addDays, localDate } from "../src/lib/ops/dates";
import {
  buildDigest,
  digestHtml,
  digestSubject,
  digestText,
  parseRecipients,
  sendDigest,
} from "../src/lib/ops/digest";
import { BACKUP_CRON, DIGEST_CRON, scheduled } from "../src/lib/ops/scheduled";

// Monday 15 Dec 2026, 15:00 UTC = 7 a.m. in Los Angeles.
const NOW = new Date("2026-12-15T15:00:00Z");
const TODAY = "2026-12-15";

let db: Db;

before(async () => {
  db = await openSqlite(":memory:");
  await migrate(db);
  await db.batch([
    {
      text: "INSERT INTO organizations (id, name) VALUES (1, 'Lake Bank'), (2, 'O''Brien & Sons')",
    },
    {
      text: `INSERT INTO grants (id, name, status, deadline, opens_on, owner) VALUES
        (1, 'Arts Council, Round 2', 'drafting', $1, NULL, 'Ana'),
        (2, 'Far-off grant', 'planned', $2, $3, NULL),
        (3, 'Turned down', 'declined', $1, NULL, NULL),
        (4, 'Already in', 'submitted', $1, NULL, NULL)`,
      params: [addDays(TODAY, 10), addDays(TODAY, 60), addDays(TODAY, 5)],
    },
    {
      text: `INSERT INTO tasks (id, title, status, due_on, owner) VALUES
        (1, 'File the park permit', 'todo', $1, 'Ben'),
        (2, 'Book the boats', 'doing', $2, NULL),
        (3, 'Old and done', 'done', $1, NULL),
        (4, 'No date', 'todo', NULL, NULL)`,
      params: [addDays(TODAY, -3), addDays(TODAY, 4)],
    },
    {
      text: `INSERT INTO sponsorships (id, organization_id, festival_year, stage, next_step, next_step_due)
        VALUES (1, 2, 2027, 'proposal', 'Call back; send deck', $1), (2, 1, 2027, 'paid', 'Thank', $1)`,
      params: [addDays(TODAY, 2)],
    },
    {
      text: `INSERT INTO submissions (form, payload, status) VALUES
        ('vendor', '{}', 'new'), ('vendor', '{}', 'new'), ('sponsor', '{}', 'reviewed')`,
    },
  ]);
});

after(async () => {
  await db.close();
});

describe("dates", () => {
  it("uses Los Angeles time for today", () => {
    assert.equal(localDate(new Date("2026-12-16T05:00:00Z")), "2026-12-15");
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  });
});

describe("backup", () => {
  it("quotes SQL literals", () => {
    assert.equal(sqlLiteral(null), "NULL");
    assert.equal(sqlLiteral(12), "12");
    assert.equal(sqlLiteral("O'Brien"), "'O''Brien'");
    assert.equal(sqlLiteral(new Uint8Array([0, 255])), "X'00ff'");
  });

  it("dumps a database that restores to the same rows", async () => {
    const dump = await dumpDatabase(db, NOW);
    assert.ok(dump.tables >= 8);
    assert.ok(dump.sql.includes("'O''Brien & Sons'"));

    // Run the file exactly as `wrangler d1 execute --file` would.
    const { DatabaseSync } = await import("node:sqlite");
    const restored = new DatabaseSync(":memory:");
    restored.exec(dump.sql);
    const count = restored.prepare("SELECT COUNT(*) AS count FROM grants").get() as {
      count: number;
    };
    assert.equal(count.count, 4);
    const org = restored.prepare("SELECT name FROM organizations WHERE id = 2").get() as {
      name: string;
    };
    assert.equal(org.name, "O'Brien & Sons");
    const migrations = restored.prepare("SELECT id FROM schema_migrations").all();
    assert.ok(migrations.length >= 1);
    restored.close();
  });

  it("keeps 35 days and every 1st of the month", () => {
    const keys = ["d1/2026-12-14.sql", "d1/2026-11-02.sql", "d1/2026-10-01.sql", "other/x.sql"];
    assert.deepEqual(keysToPrune(keys, NOW), ["d1/2026-11-02.sql"]);
    assert.equal(backupKey(NOW), "d1/2026-12-15.sql");
  });

  it("writes to the bucket and prunes", async () => {
    const store = new Map<string, string>([["d1/2026-01-05.sql", "old"]]);
    const bucket: BucketLike = {
      async put(key, value) {
        store.set(key, value);
      },
      async list({ prefix = "" } = {}) {
        return {
          objects: [...store.keys()]
            .filter((key) => key.startsWith(prefix))
            .map((key) => ({ key, size: store.get(key)!.length, uploaded: NOW })),
          truncated: false,
        };
      },
      async delete(keys) {
        for (const key of [keys].flat()) store.delete(key);
      },
    };
    const result = await backupToBucket(db, bucket, NOW);
    assert.equal(result.key, "d1/2026-12-15.sql");
    assert.deepEqual(result.pruned, ["d1/2026-01-05.sql"]);
    assert.deepEqual([...store.keys()], ["d1/2026-12-15.sql"]);
  });
});

describe("calendar feed", () => {
  it("escapes and folds per RFC 5545", () => {
    assert.equal(icsText("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne");
    const folded = foldLine(`SUMMARY:${"é".repeat(80)}`);
    for (const line of folded.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75);
    assert.equal(folded.replace(/\r\n /g, ""), `SUMMARY:${"é".repeat(80)}`);
  });

  it("lists open deadlines, due tasks and sponsor follow-ups", async () => {
    const events = await calendarEvents(db, { origin: "https://example.org", now: NOW });
    const uids = events.map((event) => event.uid);
    assert.ok(uids.includes("grant-1-deadline@lotus-festival"));
    assert.ok(uids.includes("grant-2-opens@lotus-festival"));
    assert.ok(uids.includes("grant-4-deadline@lotus-festival"));
    assert.ok(!uids.some((uid) => uid.startsWith("grant-3")), "declined grants are left out");
    assert.ok(uids.includes("task-1@lotus-festival"));
    assert.ok(!uids.includes("task-3@lotus-festival"), "done tasks are left out");
    assert.ok(uids.includes("sponsorship-1-next@lotus-festival"));
    assert.ok(!uids.includes("sponsorship-2-next@lotus-festival"), "paid sponsors are left out");
    assert.equal(events[0].date <= events.at(-1)!.date, true);

    const ics = renderCalendar(events, NOW);
    assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
    assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
    assert.ok(ics.includes(`DTSTART;VALUE=DATE:${addDays(TODAY, 10).replace(/-/g, "")}`));
    assert.ok(ics.includes("URL:https://example.org/admin/grants/1"));
    assert.ok(ics.includes("SUMMARY:Grant deadline: Arts Council\\, Round 2"));
  });

  it("only accepts the configured token, and only a strong one", () => {
    const token = "a".repeat(32);
    assert.equal(tokenMatches(token, token), true);
    assert.equal(tokenMatches(token.slice(1), token), false);
    assert.equal(tokenMatches("", undefined), false);
    assert.equal(tokenMatches("short", "short"), false);
  });
});

describe("weekly digest", () => {
  it("collects what is due", async () => {
    const digest = await buildDigest(db, NOW);
    assert.equal(digest.today, TODAY);
    assert.deepEqual(
      digest.grants.map((item) => item.title),
      ["Arts Council, Round 2"],
    );
    assert.deepEqual(
      digest.overdueTasks.map((item) => item.title),
      ["File the park permit"],
    );
    assert.deepEqual(
      digest.upcomingTasks.map((item) => item.title),
      ["Book the boats"],
    );
    assert.deepEqual(
      digest.sponsorSteps.map((item) => item.title),
      ["O'Brien & Sons"],
    );
    assert.deepEqual(digest.submissions, [{ form: "vendor", count: 2 }]);

    assert.match(digestSubject(digest), /1 grant deadline, 1 overdue/);
    const html = digestHtml(digest, "https://example.org/");
    assert.ok(html.includes("O&#39;Brien &amp; Sons"));
    assert.ok(html.includes('href="https://example.org/admin/tasks/1"'));
    assert.ok(
      digestText(digest, "https://example.org").includes("https://example.org/admin/grants/1"),
    );
  });

  it("parses recipients and refuses to send without them", async () => {
    assert.deepEqual(parseRecipients(" a@x.org, nope ;b@y.org "), ["a@x.org", "b@y.org"]);
    const calls: unknown[] = [];
    const fetchImpl = (async (...args: unknown[]) => {
      calls.push(args);
      return new Response(JSON.stringify({ id: "em_1" }), { status: 200 });
    }) as typeof fetch;

    assert.deepEqual(await sendDigest(db, { RESEND_API_KEY: "k" }, { now: NOW, fetchImpl }), {
      sent: false,
      reason: "DIGEST_TO is not set",
    });
    assert.equal(calls.length, 0);

    const result = await sendDigest(
      db,
      { RESEND_API_KEY: "k", DIGEST_TO: "a@x.org,b@y.org", SITE_URL: "https://example.org" },
      { now: NOW, fetchImpl },
    );
    assert.deepEqual(result, { sent: true, id: "em_1", recipients: 2 });
    const [url, init] = calls[0] as [string, RequestInit];
    assert.equal(url, "https://api.resend.com/emails");
    const headers = init.headers as Record<string, string>;
    assert.equal(headers["idempotency-key"], `lotus-digest-${TODAY}`);
    const body = JSON.parse(String(init.body));
    assert.deepEqual(body.to, ["a@x.org", "b@y.org"]);
  });
});

describe("scheduled", () => {
  it("rejects a cron it does not know, and needs its bindings", async () => {
    const waits: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: (promise: Promise<unknown>) => void waits.push(promise.catch(() => {})),
    };
    await assert.rejects(scheduled({ cron: "* * * * *", scheduledTime: NOW.getTime() }, {}, ctx));
    await assert.rejects(
      scheduled({ cron: BACKUP_CRON, scheduledTime: NOW.getTime() }, {}, ctx),
      /no DB binding/,
    );
    await assert.rejects(
      scheduled({ cron: DIGEST_CRON, scheduledTime: NOW.getTime() }, {}, ctx),
      /no DB binding/,
    );
    await Promise.all(waits);
  });
});
