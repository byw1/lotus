import type { Metadata } from "next";
import Link from "next/link";

import { ButtonLink, NotConfigured, PageTitle } from "@/components/admin/ui";
import { site } from "@/config/site";
import { requireAdmin } from "@/lib/admin/session";
import { BUDGET_CATEGORIES } from "@/lib/crm/entities-money";
import { budgetSummary, grantCalendar, reminderLabel } from "@/lib/crm/money";
import { formatMoney } from "@/lib/crm/values";
import { getDb } from "@/lib/db";

import { emailGrantReminders } from "../money-actions";

export const metadata: Metadata = { title: "Money and grant dates" };

const money = (cents: number) => formatMoney(cents) || "$0";

function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
}

export default async function MoneyPage({ searchParams }: PageProps<"/admin/money">) {
  await requireAdmin();
  const db = await getDb();
  if (!db) return <NotConfigured />;

  const query = await searchParams;
  const yearText = typeof query.year === "string" && /^\d{4}$/.test(query.year) ? query.year : "";
  const year = yearText ? Number(yearText) : site.year;
  const emailed = typeof query.emailed === "string" ? query.emailed : "";

  const [budget, calendar] = await Promise.all([
    budgetSummary(db, year),
    grantCalendar(db, today()),
  ]);
  const label = (category: string) =>
    BUDGET_CATEGORIES.find((option) => option.value === category)?.label.replace(/^\w+ · /, "") ??
    category;

  return (
    <div className="grid max-w-5xl gap-10">
      <PageTitle title={`Money, ${year}`}>
        <ButtonLink href="/admin/budget/new">Add budget line</ButtonLink>
        <ButtonLink href={`/admin/budget?festival_year=${year}`} quiet>
          See every line
        </ButtonLink>
      </PageTitle>

      <section aria-labelledby="bva" className="grid gap-3">
        <h2 id="bva" className="text-xl font-medium">
          Budget vs actual
        </h2>
        {(["income", "expense"] as const).map((kind) => {
          const rows = budget.rows.filter((row) => row.kind === kind);
          const total = budget[kind];
          return (
            <table key={kind} className="border-line w-full rounded-xl border text-sm">
              <caption className="py-2 text-left font-medium">
                {kind === "income" ? "Income" : "Expenses"}
              </caption>
              <thead className="bg-bg-sunken/60">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    Category
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Budgeted
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Actual
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {kind === "income" ? "Still to come in" : "Left to spend"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.category} className="border-line border-t">
                    <th scope="row" className="px-3 py-1.5 text-left font-normal">
                      <Link
                        className="text-lake hover:underline"
                        href={`/admin/budget?festival_year=${year}&category=${row.category}`}
                      >
                        {label(row.category)}
                      </Link>{" "}
                      <span className="text-fg-muted text-xs">({row.lines})</span>
                    </th>
                    <td className="px-3 py-1.5 text-right tabular-nums">{money(row.budget)}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{money(row.actual)}</td>
                    <td
                      className={`px-3 py-1.5 text-right tabular-nums ${kind === "expense" && row.actual > row.budget ? "text-rose font-medium" : ""}`}
                    >
                      {money(row.budget - row.actual)}
                    </td>
                  </tr>
                ))}
                <tr className="border-line border-t font-medium">
                  <th scope="row" className="px-3 py-1.5 text-left">
                    Total
                  </th>
                  <td className="px-3 py-1.5 text-right tabular-nums">{money(total.budget)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{money(total.actual)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {money(total.budget - total.actual)}
                  </td>
                </tr>
              </tbody>
            </table>
          );
        })}
        <p className="text-sm">
          Net: budgeted {money(budget.income.budget - budget.expense.budget)}, actual{" "}
          {money(budget.income.actual - budget.expense.actual)}.
        </p>
        <p className="text-fg-muted text-xs">
          Sponsorship cash marked received for {year}: {money(budget.sponsorCashReceived)}. The
          ledger does not add sponsorships by itself; record each payment as an income line so the
          books have one source. Cancelled lines are left out.
        </p>
      </section>

      <section aria-labelledby="calendar" className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="calendar" className="text-xl font-medium">
            Grant deadlines and reports, next 30 days
          </h2>
          <form action={emailGrantReminders}>
            <button
              type="submit"
              className="border-line hover:border-line-strong rounded-full border px-4 py-1.5 text-sm"
            >
              Email this list to me
            </button>
          </form>
        </div>
        {emailed ? (
          <p role="status" className="text-sm">
            {emailed === "sent"
              ? "Sent to your email."
              : emailed === "logged"
                ? "Email is not set up on this server (no RESEND_API_KEY), so the list was written to the server log instead."
                : "The email could not be sent. Try again later."}
          </p>
        ) : null}
        {calendar.length ? (
          <ul className="border-line divide-line divide-y rounded-xl border text-sm">
            {calendar.map((reminder) => (
              <li
                key={`${reminder.kind}-${reminder.grantId}`}
                className="flex flex-wrap gap-x-4 gap-y-1 p-3"
              >
                <Link
                  className="text-lake font-medium hover:underline"
                  href={`/admin/grants/${reminder.grantId}`}
                >
                  {reminder.name}
                </Link>
                <span className="text-fg-muted">{reminder.funder}</span>
                <span className={reminder.daysLeft <= 3 ? "text-rose font-medium" : ""}>
                  {reminderLabel(reminder)} ({reminder.due})
                </span>
                {reminder.window ? (
                  <span className="text-fg-muted">{reminder.window}-day reminder</span>
                ) : null}
                {reminder.kind === "deadline" ? (
                  <span className="text-fg-muted">
                    Packet {reminder.packetDone}/{reminder.packetTotal}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-sm">
            Nothing due. Deadlines come from open grants (researching, planned, drafting); reports
            from awarded grants with a report due date.
          </p>
        )}
        <p className="text-fg-muted text-xs">
          Reminders step up at 30, 14 and 3 days before each date. Overdue reports stay here until
          they are marked submitted.
        </p>
      </section>
    </div>
  );
}
