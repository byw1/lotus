import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ButtonLink, NotConfigured, PageTitle, RecordTable } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/session";
import { getEntity } from "@/lib/crm/entities";
import { listRecords } from "@/lib/crm/repo";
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

      <p className="text-fg-muted text-sm" aria-live="polite">
        {rows.length === 1 ? "1 record" : `${rows.length} records`}
      </p>
      <RecordTable entity={entity} rows={rows} />
    </div>
  );
}
