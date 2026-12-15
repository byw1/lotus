import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PrintSheet } from "@/components/admin/money/PrintSheet";
import { NotConfigured } from "@/components/admin/ui";
import { finance } from "@/config/finance";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import { SPONSOR_LEVELS } from "@/lib/crm/entities";
import {
  acknowledgmentText,
  invoiceNumber,
  sponsorPaperwork,
  type SponsorPaperwork,
} from "@/lib/crm/money";
import { formatMoney } from "@/lib/crm/values";
import { getDb } from "@/lib/db";

/**
 * Printable paperwork for one sponsorship: /admin/print/invoice/12,
 * /admin/print/acknowledgment/12, /admin/print/sponsor-report/12.
 */

const KINDS = {
  invoice: "Invoice",
  acknowledgment: "Acknowledgment letter",
  "sponsor-report": "Sponsor report",
} as const;
type Kind = keyof typeof KINDS;

export async function generateMetadata({
  params,
}: PageProps<"/admin/print/[kind]/[id]">): Promise<Metadata> {
  const { kind } = await params;
  return { title: KINDS[kind as Kind] ?? "Print" };
}

function longDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function laToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function levelLabel(level: unknown): string {
  return SPONSOR_LEVELS.find((option) => option.value === level)?.label ?? "Sponsorship";
}

function Letterhead() {
  return (
    <header className="mb-8 border-b border-black/20 pb-4">
      <p className="font-display text-2xl">{site.nonprofit.legalName}</p>
      <p className="text-sm text-black/70">
        {site.nonprofit.status} · EIN {site.nonprofit.ein}
        {finance.remitAddress ? ` · ${finance.remitAddress}` : ""}
      </p>
      <p className="text-sm text-black/70">Presenting the {site.name}</p>
    </header>
  );
}

export default async function PrintPage({ params }: PageProps<"/admin/print/[kind]/[id]">) {
  await requireAdmin();
  const { kind, id: idText } = await params;
  const id = Number(idText);
  if (!(kind in KINDS) || !Number.isInteger(id) || id <= 0) notFound();

  const db = await getDb();
  if (!db) return <NotConfigured />;
  const paperwork = await sponsorPaperwork(db, id);
  if (!paperwork) notFound();

  const back = `/admin/sponsorships/${id}`;
  switch (kind as Kind) {
    case "invoice":
      return <Invoice paperwork={paperwork} back={back} />;
    case "acknowledgment":
      return <AcknowledgmentLetter paperwork={paperwork} back={back} />;
    case "sponsor-report":
      return <SponsorReport paperwork={paperwork} back={back} />;
  }
}

function Invoice({ paperwork, back }: { paperwork: SponsorPaperwork; back: string }) {
  const { sponsorship, organization } = paperwork;
  const issued = typeof sponsorship.invoiced_on === "string" ? sponsorship.invoiced_on : laToday();
  const due =
    typeof sponsorship.invoice_due_on === "string"
      ? sponsorship.invoice_due_on
      : addDays(issued, finance.termsDays);
  const cash = Number(sponsorship.amount_cents ?? 0);

  const notes: string[] = [];
  if (!cash) notes.push("There is no cash amount on this sponsorship yet.");
  if (!finance.remitAddress)
    notes.push(
      "No mailing address for checks is on file (src/config/finance.ts). Confirm it with the board before sending.",
    );
  if (!sponsorship.invoiced_on)
    notes.push("Dated today. Set “Invoice sent” on the sponsorship once it goes out.");
  if (!organization.address)
    notes.push("The sponsor has no address on file; the bill-to block shows the name only.");
  if (sponsorship.stage !== "approved" && sponsorship.stage !== "paid")
    notes.push("This sponsorship is not marked Commission approved yet.");

  return (
    <PrintSheet
      backHref={back}
      notes={
        notes.length ? (
          <ul className="list-disc pl-5">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ) : null
      }
    >
      <Letterhead />
      <div className="mb-8 flex flex-wrap justify-between gap-6">
        <div>
          <p className="text-xs tracking-wide text-black/60 uppercase">Bill to</p>
          <p className="font-medium">{String(organization.name)}</p>
          {organization.address ? (
            <p className="whitespace-pre-line">{String(organization.address)}</p>
          ) : null}
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-4 text-sm">
          <dt className="text-black/60">Invoice</dt>
          <dd className="font-medium">{invoiceNumber(sponsorship)}</dd>
          <dt className="text-black/60">Date</dt>
          <dd>{longDate(issued)}</dd>
          <dt className="text-black/60">Due</dt>
          <dd>{longDate(due)}</dd>
        </dl>
      </div>
      <table className="mb-8 w-full text-sm">
        <thead>
          <tr className="border-b border-black/30 text-left">
            <th scope="col" className="py-2">
              Description
            </th>
            <th scope="col" className="py-2 text-right">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-black/10">
            <td className="py-2">
              {levelLabel(sponsorship.level).replace(/ · .*/, "")} sponsorship, {site.name}{" "}
              {String(sponsorship.festival_year)}
            </td>
            <td className="py-2 text-right tabular-nums">{formatMoney(cash) || "$0"}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="py-2 text-left">
              Total due
            </th>
            <td className="py-2 text-right font-medium tabular-nums">
              {formatMoney(cash) || "$0"}
            </td>
          </tr>
        </tfoot>
      </table>
      <p className="text-sm">
        Please make checks payable to <strong>{finance.payableTo}</strong>
        {finance.remitAddress ? ` and mail to ${finance.remitAddress}` : ""}, and write the invoice
        number on the check.
      </p>
      <p className="mt-4 text-sm text-black/70">
        {site.nonprofit.legalName} is a {site.nonprofit.status} (EIN {site.nonprofit.ein}). A
        written acknowledgment for your tax records will follow once payment is received.
      </p>
    </PrintSheet>
  );
}

function AcknowledgmentLetter({ paperwork, back }: { paperwork: SponsorPaperwork; back: string }) {
  const letter = acknowledgmentText(paperwork, site.nonprofit.legalName, site.nonprofit.ein);
  if (!letter.ok) {
    return (
      <PrintSheet
        backHref={back}
        notes={
          <>
            <p className="font-medium">This letter needs a few facts first:</p>
            <ul className="list-disc pl-5">
              {letter.missing.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="mt-2">Add them on the sponsorship, then come back.</p>
          </>
        }
      >
        <p className="text-black/60">No letter yet.</p>
      </PrintSheet>
    );
  }

  const { sponsorship, organization } = paperwork;
  const date =
    typeof sponsorship.acknowledged_on === "string" ? sponsorship.acknowledged_on : laToday();
  const notes = [
    letter.belowThreshold
      ? "This gift is under $250, so the IRS does not require a letter, but sending one is still good practice."
      : null,
    !finance.signer
      ? "No signer is on file (src/config/finance.ts); sign by hand above the line."
      : null,
    !sponsorship.acknowledged_on
      ? "Dated today. Set “Acknowledgment letter sent” on the sponsorship once it goes out."
      : null,
    "Based on the IRS rules for written acknowledgments (irs.gov, Charitable contributions: written acknowledgments, and Publication 1771). Whether booth space or advertising has value is the board's call with its tax adviser.",
  ].filter(Boolean) as string[];

  return (
    <PrintSheet
      backHref={back}
      notes={
        <ul className="list-disc pl-5">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      }
    >
      <Letterhead />
      <p className="mb-6">{longDate(date)}</p>
      <p className="mb-6">
        {String(organization.name)}
        {organization.address ? (
          <>
            <br />
            <span className="whitespace-pre-line">{String(organization.address)}</span>
          </>
        ) : null}
      </p>
      {letter.paragraphs.map((paragraph) => (
        <p key={paragraph} className="mb-4">
          {paragraph}
        </p>
      ))}
      <p className="mt-10">With gratitude,</p>
      <div className="mt-12 w-64 border-t border-black/40 pt-1 text-sm">
        {finance.signer ?? "Authorized officer"}
        <br />
        {site.nonprofit.legalName}
      </div>
    </PrintSheet>
  );
}

function SponsorReport({ paperwork, back }: { paperwork: SponsorPaperwork; back: string }) {
  const { sponsorship, organization, benefits } = paperwork;
  const delivered = benefits.filter((benefit) => benefit.done);
  const notes = [
    !benefits.length ? "There is no benefits checklist on this sponsorship yet." : null,
    benefits.length > delivered.length
      ? `${benefits.length - delivered.length} promised benefit(s) are not marked delivered. Check before sending.`
      : null,
    !sponsorship.report_notes
      ? "Add attendance, photos and press in “Post-festival report notes”."
      : null,
  ].filter(Boolean) as string[];

  return (
    <PrintSheet
      backHref={back}
      notes={
        notes.length ? (
          <ul className="list-disc pl-5">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ) : null
      }
    >
      <Letterhead />
      <h1 className="font-display mb-1 text-3xl">Thank you, {String(organization.name)}</h1>
      <p className="mb-6 text-black/70">
        Your {levelLabel(sponsorship.level).replace(/ · .*/, "")} sponsorship of the{" "}
        {String(sponsorship.festival_year)} {site.name}
        {sponsorship.amount_cents ? ` (${formatMoney(sponsorship.amount_cents)})` : ""}
      </p>
      {sponsorship.report_notes ? (
        <section className="mb-6">
          <h2 className="mb-2 text-lg font-medium">The festival</h2>
          <p className="whitespace-pre-line">{String(sponsorship.report_notes)}</p>
        </section>
      ) : null}
      <section>
        <h2 className="mb-2 text-lg font-medium">What your sponsorship received</h2>
        {benefits.length ? (
          <table className="w-full text-sm">
            <tbody>
              {benefits.map((benefit) => (
                <tr key={benefit.id} className="border-b border-black/10 align-top">
                  <td className="py-2 pr-4">
                    <span className="font-medium">{benefit.item}</span>
                    {benefit.detail ? (
                      <span className="block text-black/70">{benefit.detail}</span>
                    ) : null}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap">
                    {benefit.done ? "Delivered" : "Pending"}
                    {benefit.proof ? (
                      <span className="block text-xs text-black/60">{benefit.proof}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-black/60">No benefits recorded.</p>
        )}
      </section>
      <p className="mt-8">
        We hope to welcome you back in {Number(sponsorship.festival_year) + 1}.
      </p>
    </PrintSheet>
  );
}
