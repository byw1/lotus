import type { Metadata } from "next";
import Link from "next/link";

import { NotConfigured, PageTitle } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/session";
import { searchEverything } from "@/lib/crm/repo";
import { getDb } from "@/lib/db";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: PageProps<"/admin/search">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;

  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  const hits = await searchEverything(db, q);
  const groups = Map.groupBy(hits, (hit) => hit.entity.plural);

  return (
    <div className="grid max-w-4xl gap-6">
      <PageTitle title="Search everything" />
      <form role="search" className="flex gap-2">
        <label htmlFor="search-all" className="sr-only">
          Search
        </label>
        <input
          id="search-all"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="A company, a person, a grant…"
          className="border-line w-full rounded-lg border px-3 py-2"
        />
        <button
          type="submit"
          className="bg-lake-solid rounded-full px-5 py-2 text-sm font-medium text-white"
        >
          Search
        </button>
      </form>
      {q.trim().length >= 2 && !hits.length ? (
        <p className="text-fg-muted">Nothing matches “{q}”.</p>
      ) : null}
      {[...groups].map(([label, items]) => (
        <section key={label} className="grid gap-2">
          <h2 className="text-lg font-medium">{label}</h2>
          <ul className="grid gap-1 text-sm">
            {items.map((hit) => (
              <li key={`${hit.entity.key}-${hit.id}`}>
                <Link
                  href={`/admin/${hit.entity.key}/${hit.id}`}
                  className="text-lake hover:underline"
                >
                  {hit.title || "(untitled)"}
                </Link>
                {hit.detail ? <span className="text-fg-muted"> · {hit.detail}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
