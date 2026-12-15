import { removeDocument } from "@/app/admin/vendors/actions";
import { getDb } from "@/lib/db";
import { ACCEPT_ATTRIBUTE, formatBytes, getStore, listDocuments } from "@/lib/documents";

import { UploadForm } from "@/components/documents/UploadForm";

/**
 * Files attached to any record, with an upload form. Drop it on a record page
 * with the record's entity key and id.
 */
export async function Documents({
  recordType,
  recordId,
  returnTo,
}: {
  recordType: string;
  recordId: number;
  returnTo: string;
}) {
  const db = await getDb();
  if (!db) return null;
  const [documents, store] = await Promise.all([
    listDocuments(db, recordType, recordId),
    getStore(),
  ]);

  return (
    <section aria-labelledby="documents" className="grid gap-3">
      <h2 id="documents" className="text-xl font-medium">
        Files
      </h2>
      {documents.length ? (
        <ul className="border-line divide-line divide-y rounded-xl border text-sm">
          {documents.map((document) => (
            <li key={document.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
              <a
                href={`/admin/documents/${document.id}`}
                className="text-lake font-medium hover:underline"
              >
                {document.filename}
              </a>
              {document.label ? <span>{document.label}</span> : null}
              <span className="text-fg-muted">
                {formatBytes(document.size_bytes)} · {document.created_at.slice(0, 10)}
                {document.uploaded_by ? ` · ${document.uploaded_by}` : ""}
              </span>
              <form action={removeDocument.bind(null, document.id)} className="ml-auto">
                <button type="submit" className="text-rose-deep text-xs hover:underline">
                  Delete file
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-fg-muted text-sm">No files yet.</p>
      )}
      {store ? (
        <UploadForm
          action="/admin/documents/upload"
          fields={{ record_type: recordType, record_id: String(recordId), return_to: returnTo }}
          accept={ACCEPT_ATTRIBUTE}
          label="Attach file"
          withLabel
          compact
        />
      ) : (
        <p className="text-fg-muted text-sm">
          File storage is not configured on this server (the <code>DOCUMENTS</code> R2 binding).
        </p>
      )}
    </section>
  );
}
