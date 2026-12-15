import type { Metadata } from "next";
import Link from "next/link";

import { NotConfigured, PageTitle } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/session";
import { findDuplicates } from "@/lib/crm/duplicates";
import { displayValue } from "@/lib/crm/repo";
import { getDb, type Row } from "@/lib/db";
import type { EntityDef } from "@/lib/crm/entities";

import { mergeDuplicate } from "../actions";

export const metadata: Metadata = { title: "Possible duplicates" };

function Card({ entity, row }: { entity: EntityDef; row: Row }) {
  return (
    <div className="grid gap-1 text-sm">
      <Link
        href={`/admin/${entity.key}/${String(row.id)}`}
        className="text-lake font-medium hover:underline"
      >
        {String(row[entity.titleField] ?? "")}
      </Link>
      {entity.fields
        .filter((field) => field.name !== entity.titleField && field.type !== "organization")
        .map((field) => [field.label, displayValue(field, row)] as const)
        .filter(([, value]) => value)
        .slice(0, 6)
        .map(([label, value]) => (
          <p key={label} className="text-fg-muted truncate">
            {label}: {value}
          </p>
        ))}
    </div>
  );
}

export default async function DuplicatesPage() {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;
  const pairs = await findDuplicates(db);
  const button =
    "border-line hover:border-line-strong rounded-full border px-3 py-1 text-xs whitespace-nowrap";

  return (
    <div className="grid max-w-5xl gap-6">
      <div>
        <PageTitle title="Possible duplicates" />
        <p className="text-fg-muted -mt-4 max-w-3xl text-sm">
          Organizations with nearly the same name, website or email, and contacts with the same
          email. Merging keeps the one you choose, fills its blanks from the other, moves every
          contact, sponsorship, booth, grant, task and log entry over, and deletes the other. It can
          be undone from Recent changes.
        </p>
      </div>
      {!pairs.length ? (
        <p className="text-sm">No likely duplicates. Nice and tidy.</p>
      ) : (
        <ul className="grid gap-3">
          {pairs.map(({ entity, a, b, reason }) => (
            <li
              key={`${entity.key}-${String(a.id)}-${String(b.id)}`}
              className="border-line grid gap-3 rounded-xl border p-4"
            >
              <p className="text-fg-muted text-xs">
                {entity.plural} · {reason}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {[
                  [a, b],
                  [b, a],
                ].map(([keep, drop]) => (
                  <div key={String(keep.id)} className="flex items-start justify-between gap-3">
                    <Card entity={entity} row={keep} />
                    <form
                      action={mergeDuplicate.bind(
                        null,
                        entity.key,
                        Number(keep.id),
                        Number(drop.id),
                      )}
                    >
                      <button type="submit" className={button}>
                        Keep this one
                      </button>
                    </form>
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
