import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CopyButton } from "@/components/admin/CopyButton";
import { ButtonLink, NotConfigured, PageTitle, RecordTable } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/session";

import { saveView } from "../actions";
import { getEntity } from "@/lib/crm/entities";
import { emailList, listRecords } from "@/lib/crm/repo";
import { getDb } from "@/lib/db";

export async function generateMetadata({
  params,
}: PageProps<"/admin/[entity]">): Promise<Metadata> {
  const entity = getEntity((await params).entity);
  return { title: entity?.plural ?? "Not found" };
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function EntityList({ params, searchParams }: PageProps<"/admin/[entity]">) {
  await requireAdmin();
  const entity = getEntity((await params).entity);
  if (!entity) notFound();

  const db = await getDb();
  if (!db) return <NotConfigured />;

  const query = await searchParams;
  const q = first(query.q);
  const filterFields = entity.fields.filter((field) => field.filter);
  const filters = Object.fromEntries(
    filterFields.map((field) => [field.name, first(query[field.name])]),
  );
  const rows = await listRecords(db, entity, { q, filters });

  const exportQuery = new URLSearchParams(
    Object.entries({ q, ...filters }).filter(([, value]) => value) as [string, string][],
  );
  const input = "rounded-lg border border-line bg-white px-3 py-1.5 text-sm";

  return (
    <div className="grid gap-5">
      <PageTitle title={entity.plural}>
        {entity.noCreate ? null : (
          <ButtonLink href={`/admin/${entity.key}/new`}>
            Add {entity.singular.toLowerCase()}
          </ButtonLink>
        )}
        {entity.noCreate ? null : (
          <ButtonLink href={`/admin/${entity.key}/import`} quiet>
            Import CSV
          </ButtonLink>
        )}
        <ButtonLink
          href={`/admin/${entity.key}/export${exportQuery.size ? `?${exportQuery}` : ""}`}
          quiet
        >
          Download CSV
        </ButtonLink>
      </PageTitle>
      <p className="text-fg-muted -mt-3 max-w-3xl text-sm">{entity.description}</p>

      <form role="search" className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <label htmlFor="q" className="text-xs font-medium">
            Search
          </label>
          <input id="q" name="q" type="search" defaultValue={q} className={input} />
        </div>
        {filterFields.map((field) => (
          <div key={field.name} className="grid gap-1">
            <label htmlFor={`filter-${field.name}`} className="text-xs font-medium">
              {field.label}
            </label>
            {field.type === "year" ? (
              <input
                id={`filter-${field.name}`}
                name={field.name}
                type="number"
                defaultValue={filters[field.name]}
                className={`${input} w-28`}
              />
            ) : (
              <select
                id={`filter-${field.name}`}
                name={field.name}
                defaultValue={filters[field.name]}
                className={input}
              >
                <option value="">All</option>
                {field.options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        ))}
        <button
          type="submit"
          className="border-line hover:border-line-strong rounded-full border px-4 py-1.5 text-sm"
        >
          Apply
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-fg-muted text-sm" aria-live="polite">
          {rows.length === 1 ? "1 record" : `${rows.length} records`}
        </p>
        {exportQuery.size ? (
          <form
            action={saveView.bind(null, `/admin/${entity.key}?${exportQuery}`)}
            className="flex gap-2"
          >
            <label htmlFor="view-name" className="sr-only">
              Name this view
            </label>
            <input
              id="view-name"
              name="name"
              required
              maxLength={60}
              placeholder="Name this view, e.g. Food vendors"
              className={`${input} w-64`}
            />
            <button
              type="submit"
              className="border-line hover:border-line-strong rounded-full border px-4 py-1.5 text-sm"
            >
              Save to sidebar
            </button>
          </form>
        ) : null}
      </div>
      {rows.length ? (
        <RecordTable entity={entity} rows={rows} />
      ) : (
        <div className="border-line grid justify-items-start gap-3 rounded-xl border border-dashed p-6 text-sm">
          {exportQuery.size ? (
            <p>Nothing matches those filters.</p>
          ) : (
            <>
              <p>No {entity.plural.toLowerCase()} yet.</p>
              {entity.noCreate ? (
                <p className="text-fg-muted">They arrive here from the forms on the website.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <ButtonLink href={`/admin/${entity.key}/new`}>
                    Add the first {entity.singular.toLowerCase()}
                  </ButtonLink>
                  <ButtonLink href={`/admin/${entity.key}/import`} quiet>
                    Import a spreadsheet
                  </ButtonLink>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {entity.key === "contacts" && rows.length ? <EmailList emails={emailList(rows)} /> : null}
    </div>
  );
}

function EmailList({ emails }: { emails: string[] }) {
  if (!emails.length) return null;
  const joined = emails.join(", ");
  return (
    <section
      aria-labelledby="email-list"
      className="border-line grid max-w-3xl gap-2 rounded-xl border p-4"
    >
      <h2 id="email-list" className="font-medium">
        Email everyone shown ({emails.length})
      </h2>
      <p className="text-fg-muted text-xs">
        Filter the list above first. People marked “do not contact” are left out. Paste into BCC,
        never To.
      </p>
      <textarea
        readOnly
        value={joined}
        rows={3}
        aria-label="Email addresses"
        className="border-line rounded-lg border p-2 text-sm"
      />
      <div>
        <CopyButton text={joined} label="Copy addresses" />
      </div>
    </section>
  );
}
