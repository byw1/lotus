import type { ReactNode } from "react";

import { PrintButton } from "./PrintButton";

/**
 * A letter-size sheet for the invoice, the IRS letter and the sponsor report.
 * The admin chrome is hidden when printing; `notes` show on screen only, for
 * whatever still needs checking before it goes out.
 */
export function PrintSheet({
  backHref,
  notes,
  children,
}: {
  backHref: string;
  notes?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-4 text-sm print:hidden">
        <a href={backHref} className="text-lake hover:underline">
          Back to the record
        </a>
        <PrintButton />
        <span className="text-fg-muted">Or save as PDF from the print dialog.</span>
      </div>
      {notes ? (
        <div className="max-w-[8.5in] rounded-xl border border-dashed border-current/30 p-4 text-sm print:hidden">
          {notes}
        </div>
      ) : null}
      <article className="border-line max-w-[8.5in] rounded-sm border bg-white p-[0.75in] text-[15px] leading-relaxed text-black print:max-w-none print:border-0 print:p-0">
        {children}
      </article>
    </div>
  );
}
