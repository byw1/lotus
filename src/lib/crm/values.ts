import type { EntityDef, FieldDef } from "./entities";

/**
 * Turning form input into column values, and column values back into text.
 *
 * Kept free of database and framework imports so it can be unit tested
 * directly.
 */

export type ParseResult =
  { ok: true; values: Record<string, unknown> } | { ok: false; errors: Record<string, string> };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "$1,250.50" → 125050. Returns NaN for anything that is not money. */
export function parseMoney(input: string): number {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  return Math.round(Number(cleaned) * 100);
}

export function formatMoney(cents: unknown): string {
  if (cents === null || cents === undefined || cents === "") return "";
  const value = Number(cents) / 100;
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  });
}

function parseField(field: FieldDef, raw: string | null): { value?: unknown; error?: string } {
  const text = (raw ?? "").trim();

  if (field.type === "bool") return { value: raw === "on" || raw === "true" };

  if (!text) {
    if (field.required) return { error: `${field.label} is required.` };
    return { value: field.type === "select" && field.defaultValue ? field.defaultValue : null };
  }
  if (text.length > 10_000) return { error: `${field.label} is too long.` };

  switch (field.type) {
    case "email":
      return EMAIL.test(text)
        ? { value: text.toLowerCase() }
        : { error: "That does not look like an email address." };
    case "url": {
      const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
      try {
        const url = new URL(withScheme);
        if (!url.hostname.includes(".")) throw new Error("no host");
        return { value: url.toString() };
      } catch {
        return { error: "That does not look like a web address." };
      }
    }
    case "select":
      return field.options?.some((option) => option.value === text)
        ? { value: text }
        : { error: `Choose a ${field.label.toLowerCase()} from the list.` };
    case "date":
      return DATE.test(text) && !Number.isNaN(Date.parse(text))
        ? { value: text }
        : { error: "Use a date like 2027-07-10." };
    case "money": {
      const cents = parseMoney(text);
      return Number.isNaN(cents)
        ? { error: "Enter an amount like 5000 or 5,000.00." }
        : { value: cents };
    }
    case "year": {
      const year = Number(text);
      return Number.isInteger(year) && year >= 1972 && year <= 2100
        ? { value: year }
        : { error: "Enter a four-digit year." };
    }
    case "organization": {
      const id = Number(text);
      return Number.isInteger(id) && id > 0 ? { value: id } : { error: "Choose an organization." };
    }
    case "text":
      return text.length > 500 ? { error: `${field.label} is too long.` } : { value: text };
    default:
      return { value: text };
  }
}

/** Validate a submitted form against an entity's editable fields. */
export function parseRecord(entity: EntityDef, form: { get(name: string): unknown }): ParseResult {
  const values: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const field of entity.fields) {
    if (field.readOnly) continue;
    const raw = form.get(field.name);
    const result = parseField(field, typeof raw === "string" ? raw : null);
    if (result.error) errors[field.name] = result.error;
    else values[field.name] = result.value;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, values };
}

/** A column value as the text an `<input>` expects. */
export function toInputValue(field: FieldDef, value: unknown): string {
  if (value === null || value === undefined) return field.defaultValue ?? "";
  if (field.type === "money") return (Number(value) / 100).toFixed(2).replace(/\.00$/, "");
  if (field.type === "bool") return value ? "on" : "";
  return String(value);
}

/** One CSV cell, quoted per RFC 4180, with spreadsheet formula injection defused. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  // A cell beginning with = + - @ is run as a formula by Excel and Sheets.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
