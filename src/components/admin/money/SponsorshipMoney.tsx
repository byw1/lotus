import Link from "next/link";

import {
  addCustomBenefit,
  fillTierBenefits,
  removeBenefit,
  toggleBenefit,
} from "@/app/admin/money-actions";
import { benefitsForLevel } from "@/lib/crm/entities-money";
import { listBenefits } from "@/lib/crm/money";
import { formatMoney } from "@/lib/crm/values";
import type { Db, Row } from "@/lib/db";

const button =
  "rounded-full border border-line px-3 py-1 text-xs hover:border-line-strong whitespace-nowrap";
const primary =
  "bg-lake-solid hover:bg-lake-deep rounded-full px-4 py-1.5 text-sm font-medium text-white";
const input = "rounded-lg border border-line bg-white px-3 py-1.5 text-sm";

/**
 * On a sponsorship's page: the paperwork (invoice, IRS letter, report) and the
 * checklist of what the sponsor was promised.
 */
export async function SponsorshipMoney({ db, record }: { db: Db; record: Row }) {
  const id = Number(record.id);
  const benefits = await listBenefits(db, id);
  const done = benefits.filter((benefit) => benefit.done).length;
  const canFill = benefitsForLevel(String(record.level)).length > 0;
  const cash = Number(record.amount_cents ?? 0);

  const steps: { label: string; date: unknown; href: string; link: string }[] = [
    {
      label: "Invoice",
      date: record.invoiced_on,
      href: `/admin/print/invoice/${id}`,
      link: "Print invoice",
    },
    { label: "Payment", date: record.paid_on, href: "", link: "" },
    {
      label: "IRS acknowledgment",
      date: record.acknowledged_on,
      href: `/admin/print/acknowledgment/${id}`,
      link: "Print letter",
    },
    {
      label: "Post-festival report",
      date: record.report_sent_on,
      href: `/admin/print/sponsor-report/${id}`,
      link: "Print report",
    },
  ];

  return (
    <div className="grid gap-8">
      <section aria-labelledby="paperwork" className="grid gap-3">
        <h2 id="paperwork" className="text-xl font-medium">
          Paperwork
        </h2>
        <ol className="border-line grid gap-0 rounded-xl border text-sm sm:grid-cols-4">
          {steps.map((step) => (
            <li
              key={step.label}
              className="border-line grid gap-1 p-3 sm:border-l sm:first:border-l-0"
            >
              <span className="text-fg-muted text-xs tracking-wide uppercase">{step.label}</span>
              <span>{step.date ? `Done ${String(step.date)}` : "Not yet"}</span>
              {step.href ? (
                <Link
                  href={step.href}
                  target="_blank"
                  className="text-lake text-xs hover:underline"
                >
                  {step.link}
                </Link>
              ) : null}
            </li>
          ))}
        </ol>
        <p className="text-fg-muted text-xs">
          Dates are set in the form below. The IRS letter is required for gifts of $250 or more
          {cash && cash < 25_000 ? " (this one is under $250, so it is optional)" : ""}; it needs
          the payment date and a good-faith value of benefits.
        </p>
      </section>

      <section aria-labelledby="benefits" className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="benefits" className="text-xl font-medium">
            Benefits promised{" "}
            <span className="text-fg-muted text-base font-normal">
              · {done} of {benefits.length} delivered
              {record.benefits_value_cents !== null && record.benefits_value_cents !== undefined
                ? ` · valued at ${formatMoney(record.benefits_value_cents) || "$0"}`
                : ""}
            </span>
          </h2>
          {canFill ? (
            <form action={fillTierBenefits.bind(null, id)}>
              <button type="submit" className={button}>
                {benefits.length ? "Add any missing tier benefits" : "Fill in this tier's benefits"}
              </button>
            </form>
          ) : null}
        </div>

        {benefits.length ? (
          <ul className="border-line divide-line divide-y rounded-xl border text-sm">
            {benefits.map((benefit) => (
              <li key={benefit.id} className="grid gap-2 p-3 sm:grid-cols-[1fr_auto]">
                <div>
                  <p className={benefit.done ? "text-fg-muted line-through" : "font-medium"}>
                    {benefit.item}
                  </p>
                  {benefit.detail ? <p className="text-fg-muted">{benefit.detail}</p> : null}
                  {benefit.done ? (
                    <p className="text-fg-muted text-xs">
                      Delivered {benefit.done_on}
                      {benefit.proof ? ` · ${benefit.proof}` : ""}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <form action={toggleBenefit.bind(null, benefit.id)} className="flex gap-2">
                    <input type="hidden" name="done" value={benefit.done ? "0" : "1"} />
                    {benefit.done ? null : (
                      <>
                        <label htmlFor={`proof-${benefit.id}`} className="sr-only">
                          Proof for {benefit.item}
                        </label>
                        <input
                          id={`proof-${benefit.id}`}
                          name="proof"
                          placeholder="Proof: photo link, page…"
                          className={`${input} w-48 text-xs`}
                        />
                      </>
                    )}
                    <button type="submit" className={button}>
                      {benefit.done ? "Undo" : "Mark delivered"}
                    </button>
                  </form>
                  <form action={removeBenefit.bind(null, benefit.id)}>
                    <button
                      type="submit"
                      className={`${button} text-fg-muted`}
                      aria-label={`Remove ${benefit.item}`}
                    >
                      Remove
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-sm">
            {canFill
              ? "No checklist yet. Fill it in from the tier, then add anything negotiated on top."
              : "Pick a tier above to fill in its benefits, or add what was agreed below."}
          </p>
        )}

        <form action={addCustomBenefit.bind(null, id)} className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs">
            Add a benefit
            <input
              name="item"
              required
              maxLength={200}
              className={input}
              placeholder="e.g. Logo on volunteer T-shirts"
            />
          </label>
          <label className="grid gap-1 text-xs">
            Detail (optional)
            <input name="detail" maxLength={500} className={input} />
          </label>
          <button type="submit" className={primary}>
            Add
          </button>
        </form>
      </section>
    </div>
  );
}
