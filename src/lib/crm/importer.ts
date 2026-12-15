import type { Db, Row, Statement } from "@/lib/db";

import { type EntityDef, type FieldDef } from "./entities";
import { parseRecord } from "./values";

/**
 * CSV import: paste or upload a spreadsheet, check every row, then add the
 * good ones in one go. Rows that fail validation or look like something
 * already in the CRM are shown and skipped, never half-imported.
 */

export const MAX_IMPORT_ROWS = 1000;

/** RFC 4180-ish CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^﻿/, "");
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ""));
}

const norm = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Which field each CSV column fills, matched on the field's name or label. */
export function mapColumns(entity: EntityDef, header: string[]): (FieldDef | null)[] {
  const fields = entity.fields.filter((field) => !field.readOnly);
  return header.map((title) => {
    const wanted = norm(title);
    return (
      fields.find(
        (field) =>
          norm(field.name) === wanted ||
          norm(field.label) === wanted ||
          (field.type === "organization" &&
            ["organization", "organization name", "company", "funder"].includes(wanted)),
      ) ?? null
    );
  });
}

export type PlannedRow = {
  line: number;
  values?: Record<string, unknown>;
  errors?: string[];
  duplicate?: string;
  preview: string;
};

export type ImportPlan = {
  columns: { header: string; field: string | null }[];
  rows: PlannedRow[];
  ready: number;
  tooMany: boolean;
};

function cellFor(field: FieldDef, raw: string, orgIds: Map<string, number>): string | null {
  const text = raw.trim();
  if (field.type === "bool") return /^(y|yes|true|1|x)$/i.test(text) ? "true" : "false";
  if (field.type === "select" && text) {
    const option = field.options?.find(
      (candidate) => norm(candidate.value) === norm(text) || norm(candidate.label) === norm(text),
    );
    return option ? option.value : text;
  }
  if (field.type === "organization" && text && !/^\d+$/.test(text)) {
    const id = orgIds.get(norm(text));
    return id ? String(id) : `missing:${text}`;
  }
  return text;
}

export async function planImport(db: Db, entity: EntityDef, csv: string): Promise<ImportPlan> {
  const [header = [], ...body] = parseCsv(csv);
  const fields = mapColumns(entity, header);
  const orgs = await db.query<{ id: number; name: string }>("SELECT id, name FROM organizations");
  const orgIds = new Map(orgs.map((org) => [norm(org.name), org.id]));

  // What already exists, to flag likely duplicates.
  const existing = new Set<string>();
  const dupField = entity.key === "contacts" ? "email" : entity.titleField;
  if (!dupField.endsWith("_id")) {
    const rows = await db.query<Row>(`SELECT ${dupField} AS v FROM ${entity.table}`);
    for (const row of rows) if (row.v) existing.add(norm(String(row.v)));
  }

  const seen = new Set<string>();
  const rows: PlannedRow[] = body.slice(0, MAX_IMPORT_ROWS).map((cells, index) => {
    const line = index + 2;
    const raw: Record<string, string> = {};
    const errors: string[] = [];
    fields.forEach((field, column) => {
      if (!field) return;
      const value = cellFor(field, cells[column] ?? "", orgIds);
      if (value?.startsWith("missing:")) {
        errors.push(`No organization named “${value.slice(8)}” yet. Add it first.`);
        return;
      }
      raw[field.name] = value ?? "";
    });
    const parsed = parseRecord(entity, { get: (name: string) => raw[name] ?? null });
    if (!parsed.ok) errors.push(...Object.values(parsed.errors));
    const key = raw[dupField] ? norm(raw[dupField]) : "";
    const preview = String(raw[entity.titleField] ?? cells[0] ?? "").slice(0, 80);
    if (errors.length) return { line, errors, preview };
    if (key && existing.has(key)) return { line, duplicate: "Already in the CRM", preview };
    if (key && seen.has(key)) return { line, duplicate: "Repeated in this file", preview };
    if (key) seen.add(key);
    return { line, values: parsed.ok ? parsed.values : undefined, preview };
  });

  return {
    columns: header.map((title, index) => ({ header: title, field: fields[index]?.label ?? null })),
    rows,
    ready: rows.filter((row) => row.values).length,
    tooMany: body.length > MAX_IMPORT_ROWS,
  };
}

/**
 * Add the plan's good rows, with one history entry each, all sharing a batch
 * id so the whole import can be undone at once. Runs in chunks of batched
 * statements, so a large file stays within D1's per-request query limit.
 */
export async function runImport(
  db: Db,
  entity: EntityDef,
  plan: ImportPlan,
  author: string,
): Promise<{ added: number; batch: string }> {
  const batch = `import-${entity.key}-${Date.now().toString(36)}`;
  const good = plan.rows.filter((row) => row.values);
  const editable = entity.fields.filter((field) => !field.readOnly).map((field) => field.name);

  for (let start = 0; start < good.length; start += 100) {
    const statements: Statement[] = [];
    for (const row of good.slice(start, start + 100)) {
      const values = row.values!;
      const columns = editable.filter(
        (name) => values[name] !== null && values[name] !== undefined,
      );
      statements.push({
        text: `INSERT INTO ${entity.table} (${columns.join(", ")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(", ")})`,
        params: columns.map((name) => values[name]),
      });
      statements.push({
        text: `INSERT INTO changes (table_name, record_id, action, label, after, author, batch)
               VALUES ($1, last_insert_rowid(), 'create', $2, $3, $4, $5)`,
        params: [
          entity.table,
          String(values[entity.titleField] ?? "").slice(0, 200) || null,
          JSON.stringify(values),
          author,
          batch,
        ],
      });
    }
    await db.batch(statements);
  }
  return { added: good.length, batch };
}
