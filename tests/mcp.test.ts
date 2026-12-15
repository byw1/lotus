import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

process.env.SQLITE_PATH = ":memory:";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import { safeNext } from "../src/lib/admin/auth";
import { runSeed } from "../src/lib/crm/seed";
import { getDb, resetDb, type Db } from "../src/lib/db";
import { buildServer } from "../src/mcp/server";

async function connect(db: Db, canWrite: boolean) {
  const server = buildServer(db, "board@example.org", { canWrite });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(clientSide);
  return client;
}

const text = (result: unknown) => (result as { content: { text: string }[] }).content[0].text;

describe("safeNext", () => {
  it("only returns to the back office or the connector consent page", () => {
    assert.equal(safeNext("/admin/tasks"), "/admin/tasks");
    assert.equal(safeNext("/oauth/authorize?client_id=x"), "/oauth/authorize?client_id=x");
    assert.equal(safeNext("//evil.example/admin"), "/admin");
    assert.equal(safeNext("https://evil.example"), "/admin");
    assert.equal(safeNext("/administrator"), "/admin");
    assert.equal(safeNext(undefined), "/admin");
  });
});

describe("the Claude connector (MCP)", () => {
  let db: Db;
  before(async () => {
    db = (await getDb())!;
    await runSeed(db);
  });
  after(() => resetDb());

  it("hides write tools from a read-only token", async () => {
    const reader = await connect(db, false);
    const names = (await reader.listTools()).tools.map((tool) => tool.name);
    assert.ok(names.includes("search") && names.includes("whats_next"));
    assert.ok(!names.includes("create_record") && !names.includes("log_activity"));
  });

  it("searches, logs activity as the signed-in person, and validates writes", async () => {
    const client = await connect(db, true);
    const hits = JSON.parse(
      text(await client.callTool({ name: "search", arguments: { query: "KTLA" } })),
    );
    const org = hits.find((hit: { type: string }) => hit.type === "organizations");
    assert.ok(org, "KTLA is in the starting data");

    await client.callTool({
      name: "log_activity",
      arguments: { organization_id: org.id, kind: "call", summary: "Asked about the Pink tier" },
    });
    const record = JSON.parse(
      text(
        await client.callTool({
          name: "get_record",
          arguments: { type: "organizations", id: org.id },
        }),
      ),
    );
    assert.equal(record.activities[0].author, "board@example.org");

    const bad = await client.callTool({
      name: "create_record",
      arguments: { type: "tasks", values: { title: "Bad date", due_on: "tomorrow" } },
    });
    assert.equal(bad.isError, true);

    const unknown = await client.callTool({
      name: "update_record",
      arguments: { type: "tasks", id: 1, values: { secret_column: "x" } },
    });
    assert.equal(unknown.isError, true);
  });
});

describe("roles", () => {
  it("treats unlisted accounts as admins and ranks viewer < editor < admin", async () => {
    const { hasRole, roleOf } = await import("../src/lib/admin/auth");
    process.env.ADMIN_ROLES = "viewer@example.org:viewer, Editor@example.org:editor";
    assert.equal(roleOf("someone@example.org"), "admin");
    assert.equal(roleOf("editor@example.org"), "editor");
    assert.equal(hasRole("viewer@example.org", "editor"), false);
    assert.equal(hasRole("editor@example.org", "editor"), true);
    assert.equal(hasRole("editor@example.org", "admin"), false);
    delete process.env.ADMIN_ROLES;
  });
});
