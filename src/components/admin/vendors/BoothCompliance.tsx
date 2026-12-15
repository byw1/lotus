import { emailVendorLink, newVendorLink, saveRequirement } from "@/app/admin/vendors/actions";
import { CopyButton } from "@/components/admin/CopyButton";
import { UploadForm } from "@/components/documents/UploadForm";
import {
  DONE_STATUSES,
  REQUIREMENT_STATUSES,
  STATUS_TONE,
  statusLabel,
} from "@/lib/crm/entities-vendors";
import { getDb } from "@/lib/db";
import { ACCEPT_ATTRIBUTE, getStore } from "@/lib/documents";
import { baseUrl } from "@/lib/vendors/base-url";
import {
  PAPERWORK_DAYS_BEFORE,
  addDays,
  boothChecklist,
  festivalStart,
  getBooth,
  vendorEmails,
} from "@/lib/vendors/compliance";
import { vendorLinkEmail } from "@/lib/vendors/email";
import { createVendorToken, VENDOR_LINK_DAYS } from "@/lib/vendors/link";

import { VendorLinkForm } from "./VendorLinkForm";

/** The booth's paperwork checklist, its files, and the vendor's self-serve link. */
export async function BoothCompliance({
  boothId,
  returnTo,
}: {
  boothId: number;
  returnTo: string;
}) {
  const db = await getDb();
  if (!db) return null;
  const booth = await getBooth(db, boothId);
  if (!booth) return null;
  const [items, start, emails, store, base] = await Promise.all([
    boothChecklist(db, boothId),
    festivalStart(db, booth.festival_year),
    vendorEmails(db, booth.organization_id),
    getStore(),
    baseUrl(),
  ]);
  const token = createVendorToken(booth.id, booth.link_version);
  const link = token ? `${base}/vendor/${token}` : null;
  const dueOn = start ? addDays(start.startsOn, -PAPERWORK_DAYS_BEFORE) : null;
  const outstanding = items.filter(
    (item) => !DONE_STATUSES.includes(item.status as never) && item.status !== "submitted",
  );
  const preview = link
    ? vendorLinkEmail({
        vendorName: booth.organization_name,
        url: link,
        dueOn,
        items: outstanding.map((item) => item.def?.label ?? item.kind),
      })
    : null;
  const done = items.filter((item) => DONE_STATUSES.includes(item.status as never)).length;

  return (
    <section aria-labelledby="paperwork" className="grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="paperwork" className="text-xl font-medium">
          Paperwork{" "}
          <span className="text-fg-muted text-base font-normal">
            · {done} of {items.length} done
            {dueOn ? ` · due ${dueOn}` : ""}
          </span>
        </h2>
      </div>

      <ul className="grid gap-3">
        {items.map((item) => (
          <li key={item.id} className="border-line grid gap-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="font-medium">{item.def?.label ?? item.kind}</h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs ${STATUS_TONE[item.status] ?? ""}`}
              >
                {statusLabel(item.status)}
              </span>
              {item.expires_on ? (
                <span
                  className={`text-xs ${start && item.expires_on < addDays(start.startsOn, 1) ? "text-rose-deep font-medium" : "text-fg-muted"}`}
                >
                  expires {item.expires_on}
                </span>
              ) : null}
              {item.document_id ? (
                <a
                  href={`/admin/documents/${item.document_id}`}
                  className="text-lake text-sm hover:underline"
                >
                  {item.document_name ?? "Open file"}
                </a>
              ) : null}
              {item.reviewed_by ? (
                <span className="text-fg-subtle ml-auto text-xs">
                  {item.reviewed_by} · {item.updated_at.slice(0, 10)}
                </span>
              ) : null}
            </div>
            <form
              // Remount when the item changes, so the fields show what was saved
              // (an upload elsewhere on the page can change the status).
              key={`${item.status}-${item.updated_at}`}
              action={saveRequirement.bind(null, item.id)}
              className="flex flex-wrap items-end gap-3 text-sm"
            >
              <label className="grid gap-1">
                <span className="text-fg-muted text-xs">Status</span>
                <select
                  name="status"
                  defaultValue={item.status}
                  className="border-line rounded-md border px-2 py-1.5"
                >
                  {REQUIREMENT_STATUSES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              {item.def?.expires !== false ? (
                <label className="grid gap-1">
                  <span className="text-fg-muted text-xs">Expires</span>
                  <input
                    type="date"
                    name="expires_on"
                    defaultValue={item.expires_on ?? ""}
                    className="border-line rounded-md border px-2 py-1"
                  />
                </label>
              ) : null}
              <label className="grid min-w-48 flex-1 gap-1">
                <span className="text-fg-muted text-xs">Note</span>
                <input
                  type="text"
                  name="notes"
                  defaultValue={item.notes ?? ""}
                  maxLength={2000}
                  className="border-line rounded-md border px-2 py-1.5"
                />
              </label>
              <button
                type="submit"
                className="border-line hover:border-line-strong rounded-full border px-4 py-1.5"
              >
                Save
              </button>
            </form>
            {store ? (
              <UploadForm
                action="/admin/documents/upload"
                fields={{ requirement_id: String(item.id), return_to: returnTo }}
                accept={ACCEPT_ATTRIBUTE}
                label={item.document_id ? "Replace file" : "Upload file"}
                compact
              />
            ) : null}
          </li>
        ))}
      </ul>

      <div className="border-line grid gap-3 rounded-xl border p-4">
        <h3 className="font-medium">The vendor&rsquo;s own page</h3>
        {link && preview ? (
          <>
            <p className="text-fg-muted text-sm">
              No account needed: the link opens this booth&rsquo;s checklist and lets the vendor
              upload files, nothing else. It works for {VENDOR_LINK_DAYS} days. Anyone with the link
              can use it, so send it only to the vendor.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="bg-bg-sunken/60 max-w-full truncate rounded px-2 py-1 text-xs">
                {link}
              </code>
              <CopyButton text={link} label="Copy link" />
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">Email it to the vendor</summary>
              <div className="mt-3">
                <VendorLinkForm
                  action={emailVendorLink.bind(null, booth.id)}
                  emails={emails}
                  preview={preview.text}
                />
              </div>
            </details>
            <form action={newVendorLink.bind(null, booth.id)}>
              <button type="submit" className="text-rose-deep text-xs hover:underline">
                Make a new link (every link sent before stops working)
              </button>
            </form>
          </>
        ) : (
          <p className="text-fg-muted text-sm">
            Vendor links need <code>VENDOR_LINK_SECRET</code> or <code>ADMIN_SESSION_SECRET</code>{" "}
            set on the server.
          </p>
        )}
      </div>
    </section>
  );
}
