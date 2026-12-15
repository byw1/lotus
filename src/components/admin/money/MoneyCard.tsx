import Link from "next/link";

import { budgetSummary, grantCalendar, reminderLabel } from "@/lib/crm/money";
import { formatMoney } from "@/lib/crm/values";
import type { Db } from "@/lib/db";

const money = (cents: number) => formatMoney(cents) || "$0";

/** Dashboard card: budget vs actual for the festival year, and grant dates due soon. */
export async function MoneyCard({ db, year, today }: { db: Db; year: number; today: string }) {
  const [budget, calendar] = await Promise.all([budgetSummary(db, year), grantCalendar(db, today)]);
  const net = {
    budget: budget.income.budget - budget.expense.budget,
    actual: budget.income.actual - budget.expense.actual,
  };

  return (
    <section aria-labelledby="money-card" className="grid gap-6 xl:grid-cols-2">
      <div className="border-line grid gap-3 rounded-xl border p-4">
        <h2 id="money-card" className="text-xl font-medium">
          Budget vs actual, {year}{" "}
          <Link href="/admin/money" className="text-lake text-sm font-normal hover:underline">
            details
          </Link>
        </h2>
        {budget.rows.length ? (
          <table className="text-sm">
            <thead>
              <tr className="text-fg-muted text-xs">
                <th scope="col" className="text-left font-normal" />
                <th scope="col" className="text-right font-normal">
                  Budgeted
                </th>
                <th scope="col" className="text-right font-normal">
                  Actual
                </th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Income", budget.income],
                  ["Expenses", budget.expense],
                  ["Net", net],
                ] as const
              ).map(([label, row]) => (
                <tr key={label} className="border-line border-t">
                  <th scope="row" className="py-1.5 text-left font-normal">
                    {label}
                  </th>
                  <td className="py-1.5 text-right tabular-nums">{money(row.budget)}</td>
                  <td className="py-1.5 text-right tabular-nums">{money(row.actual)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-fg-muted text-sm">
            No budget lines for {year} yet.{" "}
            <Link className="text-lake underline" href="/admin/budget/new">
              Add the first one
            </Link>
            .
          </p>
        )}
      </div>

      <div className="border-line grid content-start gap-3 rounded-xl border p-4">
        <h2 className="text-xl font-medium">Grant dates, next 30 days</h2>
        {calendar.length ? (
          <ul className="grid gap-1 text-sm">
            {calendar.slice(0, 6).map((reminder) => (
              <li key={`${reminder.kind}-${reminder.grantId}`}>
                <Link
                  className="text-lake hover:underline"
                  href={`/admin/grants/${reminder.grantId}`}
                >
                  {reminder.name}
                </Link>
                <span
                  className={reminder.daysLeft <= 3 ? "text-rose font-medium" : "text-fg-muted"}
                >
                  {" "}
                  · {reminderLabel(reminder)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-sm">Nothing due in the next 30 days.</p>
        )}
      </div>
    </section>
  );
}
