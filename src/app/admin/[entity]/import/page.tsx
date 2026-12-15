import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CsvImport } from "@/components/admin/CsvImport";
import { PageTitle } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/session";
import { getEntity } from "@/lib/crm/entities";

import { importCsv, undoImport } from "../../actions";

export const metadata: Metadata = { title: "Import a spreadsheet" };

export default async function ImportPage({ params }: PageProps<"/admin/[entity]/import">) {
  await requireAdmin();
  const entity = getEntity((await params).entity);
  if (!entity || entity.noCreate) notFound();
  const headings = entity.fields.filter((field) => !field.readOnly).map((field) => field.label);

  return (
    <div className="grid max-w-5xl gap-6">
      <div>
        <p className="text-fg-muted text-sm">
          <Link href={`/admin/${entity.key}`} className="text-lake hover:underline">
            {entity.plural}
          </Link>
        </p>
        <PageTitle title={`Import ${entity.plural.toLowerCase()}`} />
        <p className="text-fg-muted -mt-4 max-w-3xl text-sm">
          Export a sheet from Google Sheets or Excel as CSV, then paste it or choose the file. The
          first row should be headings such as {headings.slice(0, 5).join(", ")}. You will see every
          row checked before anything is added, and you can undo the whole import after.
        </p>
      </div>
      <CsvImport
        action={importCsv.bind(null, entity.key)}
        undo={undoImport}
        headings={headings}
        listHref={`/admin/${entity.key}`}
      />
    </div>
  );
}
