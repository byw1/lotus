import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

import { site } from "@/config/site";
import { entities, entityOrder, getEntity, type EntityDef } from "@/lib/crm/entities";
import {
  createRecord,
  dashboard,
  displayValue,
  getRecord,
  listRecords,
  organizationRelations,
  searchEverything,
  setBoardValue,
  updateRecord,
} from "@/lib/crm/repo";
import { parseRecord, toInputValue } from "@/lib/crm/values";
import type { Db, Row } from "@/lib/db";

/**
 * The festival back office as an MCP server, so Claude (claude.ai, Claude
 * Code, Claude Duet) can search, read and update it for a signed-in board
 * member.
 *
 * Deliberately missing: deleting records and sending email. Those stay in the
 * web interface, where a person does them on purpose. Every write goes through
 * the same validation as the web forms (`parseRecord`), and activities record
 * who logged them.
 *
 * Stateless: a fresh server and transport per request, which is what a Worker
 * wants. The database comes in from the caller.
 */

const ENTITY_KEYS = entityOrder as unknown as [string, ...string[]];

function la(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

function json(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function entityOr(key: string): EntityDef | null {
  return getEntity(key) ?? null;
}

/** A row with select values and money turned into readable text alongside the raw columns. */
function readable(entity: EntityDef, row: Row): Row {
  const shown: Row = { id: row.id };
  for (const field of entity.fields) {
    const text = displayValue(field, row);
    if (text !== "") shown[field.name] = text;
  }
  shown.created_at = row.created_at;
  shown.updated_at = row.updated_at;
  return shown;
}

type Input = Record<string, string | number | boolean | null>;

/** Build a form from existing values plus changes, then validate it as the web form would. */
function validate(entity: EntityDef, existing: Row | null, changes: Input) {
  const form = new Map<string, string>();
  for (const field of entity.fields) {
    if (field.readOnly) continue;
    form.set(
      field.name,
      existing ? toInputValue(field, existing[field.name]) : (field.defaultValue ?? ""),
    );
  }
  const unknown = Object.keys(changes).filter(
    (name) => !entity.fields.some((field) => field.name === name && !field.readOnly),
  );
  if (unknown.length)
    return { ok: false as const, errors: { fields: `Unknown fields: ${unknown.join(", ")}` } };
  for (const [name, value] of Object.entries(changes)) {
    const field = entity.fields.find((candidate) => candidate.name === name)!;
    if (field.type === "bool") form.set(name, value === true || value === "true" ? "on" : "");
    else form.set(name, value === null ? "" : String(value));
  }
  const result = parseRecord(entity, { get: (name: string) => form.get(name) ?? null });
  if (!result.ok) return result;
  // Only send the columns that were asked to change, on an update.
  if (existing) {
    const values = Object.fromEntries(
      Object.entries(result.values).filter(([name]) => name in changes),
    );
    return { ok: true as const, values };
  }
  return result;
}

const valueSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));

export function buildServer(db: Db, user: string, { canWrite }: { canWrite: boolean }): McpServer {
  const server = new McpServer(
    { name: "lotus-festival", version: "1.0.0" },
    {
      instructions:
        `The Los Angeles Lotus Festival back office (${site.year} festival). Call describe_schema first to learn the record types and their fields. ` +
        "Money is in US dollars when you write it and is shown formatted when you read it. Dates are YYYY-MM-DD. " +
        "Never invent a person's email, phone or other contact detail: only record what the user gave you or what a cited public source says, and put that source in the record's source field.",
    },
  );

  server.registerTool(
    "describe_schema",
    {
      title: "Describe the record types",
      description:
        "List every record type (organizations, contacts, sponsorships, booths, grants, tasks, activities, submissions, answers) with its fields, field types and allowed values.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () =>
      json(
        entityOrder.map((key) => {
          const entity = entities[key];
          return {
            type: key,
            description: entity.description,
            board_field: entity.boardField ?? null,
            fields: entity.fields.map((field) => ({
              name: field.name,
              label: field.label,
              type: field.type === "money" ? "money (dollars)" : field.type,
              required: Boolean(field.required),
              read_only: Boolean(field.readOnly),
              options: field.options?.map((option) => option.value),
              hint: field.hint,
            })),
          };
        }),
      ),
  );

  server.registerTool(
    "search",
    {
      title: "Search everything",
      description:
        "Search organizations, contacts, grants, tasks, answers and website applications by any words.",
      inputSchema: { query: z.string().min(2) },
      annotations: { readOnlyHint: true },
    },
    async ({ query }) =>
      json(
        (await searchEverything(db, query)).map((hit) => ({
          type: hit.entity.key,
          id: hit.id,
          title: hit.title,
          detail: hit.detail,
        })),
      ),
  );

  server.registerTool(
    "list_records",
    {
      title: "List records",
      description:
        "List records of one type, optionally matching words and filtered by exact field values (for example festival_year, stage, status). At most 200.",
      inputSchema: {
        type: z.enum(ENTITY_KEYS),
        query: z.string().optional(),
        filters: z.record(z.string(), z.string()).optional(),
        limit: z.number().int().min(1).max(200).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ type, query, filters, limit }) => {
      const entity = entityOr(type);
      if (!entity) return fail(`Unknown type ${type}`);
      const rows = await listRecords(db, entity, { q: query, filters, limit: limit ?? 50 });
      return json(rows.map((row) => readable(entity, row)));
    },
  );

  server.registerTool(
    "get_record",
    {
      title: "Get one record",
      description:
        "One record by type and id. For an organization this also returns its contacts, sponsorships, booths, grants, activity history and tasks.",
      inputSchema: { type: z.enum(ENTITY_KEYS), id: z.number().int().positive() },
      annotations: { readOnlyHint: true },
    },
    async ({ type, id }) => {
      const entity = entityOr(type);
      if (!entity) return fail(`Unknown type ${type}`);
      const row = await getRecord(db, entity, id);
      if (!row) return fail(`No ${entity.singular.toLowerCase()} with id ${id}.`);
      if (entity.key !== "organizations") return json(readable(entity, row));
      const related = await organizationRelations(db, id);
      return json({
        ...readable(entity, row),
        contacts: related.contacts.map((r) => readable(entities.contacts, r)),
        sponsorships: related.sponsorships.map((r) => readable(entities.sponsorships, r)),
        booths: related.booths.map((r) => readable(entities.booths, r)),
        grants: related.grants.map((r) => readable(entities.grants, r)),
        activities: related.activities.map((r) => readable(entities.activities, r)),
        tasks: related.tasks.map((r) => readable(entities.tasks, r)),
      });
    },
  );

  server.registerTool(
    "whats_next",
    {
      title: "What needs attention",
      description:
        "The dashboard: money committed, upcoming grant deadlines, open tasks, sponsor follow-ups due and new website applications. Use it for a daily or weekly brief.",
      inputSchema: { year: z.number().int().min(1972).max(2100).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ year }) => {
      const data = await dashboard(db, year ?? site.year, la());
      return json({
        today: la(),
        festival_year: data.year,
        committed_cash_dollars: data.committedCash / 100,
        committed_in_kind_dollars: data.committedInKind / 100,
        sponsor_pipeline: data.pipeline.map((row) => ({
          ...row,
          cash: row.cash / 100,
          inKind: row.inKind / 100,
        })),
        booths_by_status: data.booths,
        grant_deadlines: data.deadlines.map((row) => readable(entities.grants, row)),
        open_tasks: data.tasks.map((row) => readable(entities.tasks, row)),
        sponsor_follow_ups: data.followUps.map((row) => readable(entities.sponsorships, row)),
        new_website_applications: data.newSubmissions,
        counts: data.counts,
      });
    },
  );

  // Reading is all a token without crm:write gets.
  if (!canWrite) return server;

  server.registerTool(
    "create_record",
    {
      title: "Create a record",
      description:
        "Create a record. `values` maps field names (from describe_schema) to values. Validated like the web form; returns the new id or the errors.",
      inputSchema: { type: z.enum(ENTITY_KEYS), values: valueSchema },
    },
    async ({ type, values }) => {
      const entity = entityOr(type);
      if (!entity) return fail(`Unknown type ${type}`);
      if (entity.noCreate)
        return fail(`${entity.plural} come from the website and cannot be created here.`);
      const result = validate(entity, null, values as Input);
      if (!result.ok) return fail(`Not saved: ${JSON.stringify(result.errors)}`);
      const id = await createRecord(db, entity, result.values, `${user} via Claude`);
      return json({ created: entity.key, id });
    },
  );

  server.registerTool(
    "update_record",
    {
      title: "Update a record",
      description:
        "Change some fields of a record. Only the fields in `values` change. Validated like the web form.",
      inputSchema: {
        type: z.enum(ENTITY_KEYS),
        id: z.number().int().positive(),
        values: valueSchema,
      },
      annotations: { idempotentHint: true },
    },
    async ({ type, id, values }) => {
      const entity = entityOr(type);
      if (!entity) return fail(`Unknown type ${type}`);
      const existing = await getRecord(db, entity, id);
      if (!existing) return fail(`No ${entity.singular.toLowerCase()} with id ${id}.`);
      const result = validate(entity, existing, values as Input);
      if (!result.ok) return fail(`Not saved: ${JSON.stringify(result.errors)}`);
      await updateRecord(db, entity, id, result.values, `${user} via Claude`);
      return json({ updated: entity.key, id, fields: Object.keys(result.values) });
    },
  );

  server.registerTool(
    "move_stage",
    {
      title: "Move a card on a board",
      description:
        "Set the stage of a sponsorship, or the status of a booth, grant or task. describe_schema lists the allowed values.",
      inputSchema: {
        type: z.enum(["sponsorships", "booths", "grants", "tasks"]),
        id: z.number().int().positive(),
        value: z.string(),
      },
      annotations: { idempotentHint: true },
    },
    async ({ type, id, value }) => {
      const entity = entities[type];
      const ok = await setBoardValue(db, entity, id, value, `${user} via Claude`);
      return ok
        ? json({ moved: type, id, to: value })
        : fail(`${value} is not a ${entity.boardField} for ${type}.`);
    },
  );

  server.registerTool(
    "log_activity",
    {
      title: "Log a call, email, meeting or note",
      description:
        "Add to an organization's history. kind is one of describe_schema's activity kinds (for example call, email, meeting, note). Dated today unless occurred_on is given.",
      inputSchema: {
        organization_id: z.number().int().positive(),
        kind: z.string(),
        summary: z.string().min(1).max(5000),
        occurred_on: z.string().optional(),
      },
    },
    async ({ organization_id, kind, summary, occurred_on }) => {
      const result = validate(entities.activities, null, {
        organization_id,
        kind,
        summary,
        occurred_on: occurred_on ?? la(),
        author: user,
      });
      if (!result.ok) return fail(`Not saved: ${JSON.stringify(result.errors)}`);
      const id = await createRecord(db, entities.activities, result.values, `${user} via Claude`);
      return json({ logged: id });
    },
  );

  return server;
}

/** Answer one MCP request (Streamable HTTP, stateless, JSON responses). */
export async function handleMcp(
  request: Request,
  db: Db,
  user: string,
  access: { canWrite: boolean },
): Promise<Response> {
  const server = buildServer(db, user, access);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
