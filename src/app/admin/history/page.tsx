import type { Metadata } from "next";

import { ChangeList } from "@/components/admin/ChangeList";
import { NotConfigured, PageTitle } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/session";
import { listChanges } from "@/lib/crm/history";
import { getDb } from "@/lib/db";

import { undoLastChange } from "../actions";

export const metadata: Metadata = { title: "Recent changes" };

export default async function HistoryPage({ searchParams }: PageProps<"/admin/history">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;
  const { error } = await searchParams;
  const changes = await listChanges(db, { limit: 200 });

  return (
    <div className="grid max-w-4xl gap-6">
      <div>
        <PageTitle title="Recent changes" />
        <p className="text-fg-muted -mt-4 text-sm">
          Every add, edit, stage move and delete, and who made it. Undo puts a record back the way
          it was; a deleted organization comes back with its sponsorships, booths and log.
        </p>
      </div>
      {error ? (
        <p role="status" className="text-rose-deep text-sm">
          {String(error)}
        </p>
      ) : null}
      <ChangeList changes={changes} undo={undoLastChange} />
    </div>
  );
}
