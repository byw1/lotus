import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RecordForm } from "@/components/admin/RecordForm";
import { NotConfigured, PageTitle } from "@/components/admin/ui";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import { getEntity } from "@/lib/crm/entities";
import { organizationOptions } from "@/lib/crm/repo";
import { getDb } from "@/lib/db";

import { saveRecord } from "../../actions";

export async function generateMetadata({
  params,
}: PageProps<"/admin/[entity]/new">): Promise<Metadata> {
  const entity = getEntity((await params).entity);
  return { title: entity ? `New ${entity.singular.toLowerCase()}` : "Not found" };
}

export default async function NewRecord({
  params,
  searchParams,
}: PageProps<"/admin/[entity]/new">) {
  await requireAdmin();
  const entity = getEntity((await params).entity);
  if (!entity || entity.noCreate) notFound();

  const db = await getDb();
  if (!db) return <NotConfigured />;

  // Links like /admin/contacts/new?organization_id=12 pre-fill a field.
  const query = await searchParams;
  const initial: Record<string, string> = {};
  for (const field of entity.fields) {
    const given = query[field.name];
    if (typeof given === "string") initial[field.name] = given;
    else if (field.type === "year" && field.required) initial[field.name] = String(site.year);
    else if (field.defaultValue) initial[field.name] = field.defaultValue;
  }
  const returnTo = typeof query.returnTo === "string" ? query.returnTo : null;

  return (
    <div className="grid max-w-4xl gap-4">
      <PageTitle title={`New ${entity.singular.toLowerCase()}`} />
      <RecordForm
        fields={entity.fields}
        initial={initial}
        organizations={await organizationOptions(db)}
        action={saveRecord.bind(null, entity.key, null, returnTo)}
        submitLabel={`Add ${entity.singular.toLowerCase()}`}
      />
    </div>
  );
}
