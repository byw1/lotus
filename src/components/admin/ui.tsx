import Link from "next/link";
import type { ReactNode } from "react";

import type { EntityDef } from "@/lib/crm/entities";
import { displayValue } from "@/lib/crm/repo";
import type { Row } from "@/lib/db";

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <h1 className="font-display text-4xl">{title}</h1>
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </div>
  );
}

export function ButtonLink({
  href,
  children,
  quiet,
}: {
  href: string;
  children: ReactNode;
  quiet?: boolean;
}) {
  return (
    <Link
      href={href}
      className={
        quiet
          ? "border-line hover:border-line-strong rounded-full border px-4 py-2 text-sm"
          : "bg-lake-solid hover:bg-lake-deep rounded-full px-4 py-2 text-sm font-medium text-white"
      }
    >
      {children}
    </Link>
  );
}

export function NotConfigured() {
  return (
    <div className="border-line max-w-2xl rounded-xl border p-6">
      <h1 className="font-display mb-2 text-3xl">The database is not configured</h1>
      <p className="text-fg-muted">
        The Worker has no <code>DB</code> binding to a Cloudflare D1 database. It is declared in{" "}
        <code>wrangler.jsonc</code>, and <code>npm run deploy</code> creates the database the first
        time. In development a local database is created automatically. See{" "}
        <code>docs/OPERATIONS.md</code>.
      </p>
    </div>
  );
}

/** A table of records, columns taken from the entity's `list` fields. */
export function RecordTable({
  entity,
  rows,
  empty,
}: {
  entity: EntityDef;
  rows: Row[];
  empty?: string;
}) {
  const columns = entity.fields.filter((field) => field.list);
  if (!rows.length) return <p className="text-fg-muted text-sm">{empty ?? "Nothing here yet."}</p>;
  return (
    <div className="border-line overflow-x-auto rounded-xl border">
      <table className="w-full text-left text-sm">
        <thead className="bg-bg-sunken/60">
          <tr>
            {columns.map((field) => (
              <th key={field.name} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                {field.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={String(row.id)} className="border-line hover:bg-surface border-t align-top">
              {columns.map((field, index) => {
                const text = displayValue(field, row);
                return (
                  <td key={field.name} className="max-w-[28rem] px-3 py-2">
                    {index === 0 ? (
                      <Link
                        href={`/admin/${entity.key}/${row.id}`}
                        className="text-lake font-medium hover:underline"
                      >
                        {text || "(untitled)"}
                      </Link>
                    ) : field.type === "email" && text ? (
                      <a href={`mailto:${text}`} className="text-lake hover:underline">
                        {text}
                      </a>
                    ) : field.type === "url" && text ? (
                      <a
                        href={text}
                        target="_blank"
                        rel="noreferrer"
                        className="text-lake hover:underline"
                      >
                        {text.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                      </a>
                    ) : (
                      <span className="line-clamp-2">{text}</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
