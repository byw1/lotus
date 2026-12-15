import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

process.env.SQLITE_PATH = ":memory:";

import { askClaude } from "../src/lib/ai/claude";
import { runSeed } from "../src/lib/crm/seed";
import { getDb, resetDb, type Db } from "../src/lib/db";

type Request = {
  model: string;
  system: string;
  fallbacks: unknown;
  messages: { content: string }[];
};

/** A stand-in for the Anthropic client that records the request. */
function fakeClient(reply: { stop_reason: string; text: string }) {
  const seen: Request[] = [];
  const client = {
    beta: {
      messages: {
        create: async (request: Request) => {
          seen.push(request);
          return {
            stop_reason: reply.stop_reason,
            content: [{ type: "text", text: reply.text }],
          };
        },
      },
    },
  };
  return { client: client as never, seen };
}

describe("Ask Claude", () => {
  let db: Db;
  let ktla: number;
  before(async () => {
    db = (await getDb())!;
    await runSeed(db);
    const [row] = await db.query<{ id: number }>(
      "SELECT id FROM organizations WHERE name LIKE 'KTLA%'",
    );
    ktla = row.id;
  });
  after(() => resetDb());

  it("sends the record and the no-invention rules, with a refusal fallback", async () => {
    const { client, seen } = fakeClient({ stop_reason: "end_turn", text: "Draft text" });
    const result = await askClaude(db, "organizations", ktla, "brief", "", client);
    assert.deepEqual(result, { ok: true, text: "Draft text" });
    assert.equal(seen[0].model, "claude-opus-5-5");
    assert.equal(seen[0].fallbacks, "default");
    assert.match(seen[0].system, /Never invent/);
    assert.match(seen[0].messages[0].content, /KTLA/);
  });

  it("includes the answer bank for grant answers and needs a question", async () => {
    const { client, seen } = fakeClient({ stop_reason: "end_turn", text: "Answer" });
    const empty = await askClaude(db, "organizations", ktla, "grant_answer", " ", client);
    assert.equal(empty.ok, false);
    await askClaude(db, "organizations", ktla, "grant_answer", "Describe your mission.", client);
    assert.match(seen[0].messages[0].content, /<answer_bank>/);
    assert.match(seen[0].messages[0].content, /Describe your mission\./);
  });

  it("reports a refusal instead of an empty draft", async () => {
    const { client } = fakeClient({ stop_reason: "refusal", text: "" });
    const result = await askClaude(db, "organizations", ktla, "follow_up", "", client);
    assert.equal(result.ok, false);
  });

  it("says when the server has no API key", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const result = await askClaude(db, "organizations", ktla, "brief", "");
    assert.equal(result.ok, false);
    assert.match(!result.ok ? result.message : "", /not set up/);
  });
});
