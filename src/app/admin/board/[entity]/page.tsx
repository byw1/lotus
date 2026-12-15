import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ButtonLink, NotConfigured, PageTitle } from "@/components/admin/ui";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import { getEntity } from "@/lib/crm/entities";
import { displayValue, listRecords } from "@/lib/crm/repo";
import { getDb } from "@/lib/db";

import { moveOnBoard } from "../../actions";

export async function generateMetadata({
  params,
}: PageProps<"/admin/board/[entity]">): Promise<Metadata> {
  const entity = getEntity((await params).entity);
  return { title: entity ? `${entity.plural} board` : "Not found" };
}

/**
 * A column per stage, a card per record, and one-click buttons to move a card
 * to the next or previous stage. Works without JavaScript: each button is a
 * tiny form posting to a Server Action.
 */
export default async function Board({ params, searchParams }: PageProps<"/admin/board/[entity]">) {
  await requireAdmin();
  const entity = getEntity((await params).entity);
  const field = entity?.fields.find((candidate) => candidate.name === entity.boardField);
  if (!entity || !field?.options) notFound();

  const db = await getDb();
  if (!db) return <NotConfigured />;

  const query = await searchParams;
  const hasYear = entity.fields.some(
    (candidate) => candidate.name === "festival_year" && candidate.required,
  );
  const yearText =
    typeof query.year === "string" && /^\d{4}$/.test(query.year) ? query.year : String(site.year);
  const rows = await listRecords(db, entity, {
    filters: hasYear ? { festival_year: yearText } : {},
    limit: 2000,
  });

  // History columns are for the record, not the work; keep them out of the way.
  const columns = field.options.filter((option) => option.value !== "past");
  const details = entity.fields.filter(
    (candidate) =>
      candidate.list && candidate.name !== field.name && candidate.name !== "festival_year",
  );

  return (
    <div className="grid gap-5">
      <PageTitle title={`${entity.plural}${hasYear ? `, ${yearText}` : ""}`}>
        {entity.noCreate ? null : (
          <ButtonLink href={`/admin/${entity.key}/new`}>
            Add {entity.singular.toLowerCase()}
          </ButtonLink>
        )}
        <ButtonLink href={`/admin/${entity.key}`} quiet>
          Table view
        </ButtonLink>
      </PageTitle>

      {hasYear ? (
        <form className="flex items-end gap-2 text-sm">
          <label htmlFor="year" className="font-medium">
            Festival year
          </label>
          <input
            id="year"
            name="year"
            type="number"
            defaultValue={yearText}
            className="border-line w-24 rounded-lg border px-2 py-1"
          />
          <button type="submit" className="border-line rounded-full border px-3 py-1">
            Show
          </button>
        </form>
      ) : null}

      <div className="flex gap-3 overflow-x-auto pb-4">
        {columns.map((column, index) => {
          const cards = rows.filter((row) => row[field.name] === column.value);
          const previous = columns[index - 1];
          const next = columns[index + 1];
          return (
            <section
              key={column.value}
              aria-labelledby={`col-${column.value}`}
              className="bg-bg-sunken/50 flex w-64 shrink-0 flex-col gap-2 rounded-xl p-2"
            >
              <h2
                id={`col-${column.value}`}
                className="flex justify-between px-1 text-sm font-medium"
              >
                {column.label}
                <span className="text-fg-muted tabular-nums">{cards.length}</span>
              </h2>
              {cards.map((row) => {
                const [titleField, ...rest] = details;
                return (
                  <article
                    key={String(row.id)}
                    className="border-line grid gap-1 rounded-lg border bg-white p-3 text-sm"
                  >
                    <Link
                      href={`/admin/${entity.key}/${row.id}`}
                      className="text-lake font-medium hover:underline"
                    >
                      {displayValue(titleField, row) || "(untitled)"}
                    </Link>
                    {rest.slice(0, 3).map((detail) => {
                      const text = displayValue(detail, row);
                      return text ? (
                        <p key={detail.name} className="text-fg-muted line-clamp-2 text-xs">
                          {detail.label}: {text}
                        </p>
                      ) : null;
                    })}
                    <div className="mt-1 flex justify-between gap-2">
                      {previous ? (
                        <form
                          action={moveOnBoard.bind(
                            null,
                            entity.key,
                            Number(row.id),
                            previous.value,
                          )}
                        >
                          <button
                            type="submit"
                            className="text-fg-muted hover:text-fg text-xs"
                            aria-label={`Move back to ${previous.label}`}
                          >
                            ← {previous.label}
                          </button>
                        </form>
                      ) : (
                        <span />
                      )}
                      {next ? (
                        <form
                          action={moveOnBoard.bind(null, entity.key, Number(row.id), next.value)}
                        >
                          <button
                            type="submit"
                            className="text-lake text-xs font-medium hover:underline"
                            aria-label={`Move forward to ${next.label}`}
                          >
                            {next.label} →
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
