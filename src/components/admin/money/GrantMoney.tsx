import {
  addCustomPacketItem,
  fillDefaultPacket,
  removePacketItem,
  savePacketItem,
} from "@/app/admin/money-actions";
import { daysBetween, reminderWindow } from "@/lib/crm/entities-money";
import { listPacket } from "@/lib/crm/money";
import type { Db, Row } from "@/lib/db";

const button =
  "rounded-full border border-line px-3 py-1 text-xs hover:border-line-strong whitespace-nowrap";
const input = "rounded-lg border border-line bg-white px-3 py-1.5 text-sm";

/**
 * On a grant's page: when it is due, and the application packet checklist.
 *
 * Each packet item takes a link for now. When the documents library lands,
 * `document_id` points at a stored file instead and this list shows it.
 */
export async function GrantMoney({ db, record, today }: { db: Db; record: Row; today: string }) {
  const id = Number(record.id);
  const packet = await listPacket(db, id);
  const done = packet.filter((item) => item.done).length;

  const due = (date: unknown, what: string) => {
    if (typeof date !== "string" || !date) return null;
    const days = daysBetween(today, date);
    const window = reminderWindow(days);
    return (
      <p className={window === 3 || days < 0 ? "text-rose font-medium" : ""}>
        {what}{" "}
        {days < 0
          ? `was due ${-days} days ago`
          : days === 0
            ? "is due today"
            : `is due in ${days} days`}{" "}
        ({date}){window ? ` · ${window}-day reminder` : ""}
      </p>
    );
  };

  return (
    <section aria-labelledby="packet" className="grid gap-3">
      <div className="text-sm">
        {record.status !== "awarded" ? due(record.deadline, "The application") : null}
        {record.status === "awarded" && !record.report_submitted_on
          ? due(record.report_due_on, "The report")
          : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="packet" className="text-xl font-medium">
          Application packet{" "}
          <span className="text-fg-muted text-base font-normal">
            · {done} of {packet.length} ready
          </span>
        </h2>
        <form action={fillDefaultPacket.bind(null, id)}>
          <button type="submit" className={button}>
            {packet.length ? "Add any missing standard items" : "Start from the standard list"}
          </button>
        </form>
      </div>
      {packet.length ? (
        <ul className="border-line divide-line divide-y rounded-xl border text-sm">
          {packet.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 p-3">
              <form
                action={savePacketItem.bind(null, item.id)}
                className="flex flex-1 flex-wrap items-center gap-3"
              >
                <label className="flex min-w-56 flex-1 items-center gap-2">
                  <input type="checkbox" name="done" defaultChecked={Boolean(item.done)} />
                  <span className={item.done ? "text-fg-muted" : ""}>{item.item}</span>
                </label>
                <label htmlFor={`link-${item.id}`} className="sr-only">
                  Link for {item.item}
                </label>
                <input
                  id={`link-${item.id}`}
                  name="link"
                  defaultValue={item.link ?? ""}
                  placeholder="Link to the file"
                  className={`${input} w-56 text-xs`}
                />
                <button type="submit" className={button}>
                  Save
                </button>
                {item.link && /^https?:\/\//.test(item.link) ? (
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noreferrer"
                    className="text-lake text-xs hover:underline"
                  >
                    Open
                  </a>
                ) : null}
              </form>
              <form action={removePacketItem.bind(null, item.id)}>
                <button
                  type="submit"
                  className={`${button} text-fg-muted`}
                  aria-label={`Remove ${item.item}`}
                >
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-fg-muted text-sm">No checklist yet.</p>
      )}
      <form action={addCustomPacketItem.bind(null, id)} className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs">
          Add an item
          <input
            name="item"
            required
            maxLength={200}
            className={input}
            placeholder="e.g. Two letters of support"
          />
        </label>
        <label className="grid gap-1 text-xs">
          Link (optional)
          <input name="link" maxLength={2000} className={input} />
        </label>
        <button
          type="submit"
          className="bg-lake-solid hover:bg-lake-deep rounded-full px-4 py-1.5 text-sm font-medium text-white"
        >
          Add
        </button>
      </form>
    </section>
  );
}
