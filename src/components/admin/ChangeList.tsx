import Link from "next/link";

import { entityForTable, type Change } from "@/lib/crm/history";

const VERB = { create: "added", update: "changed", delete: "deleted" } as const;

function fields(change: Change): string {
  if (change.action !== "update" || !change.after) return "";
  const entity = entityForTable(change.table_name);
  const after = JSON.parse(change.after) as Record<string, unknown>;
  const before = JSON.parse(change.before ?? "{}") as Record<string, unknown>;
  return Object.keys(after)
    .map((name) => {
      const label = entity?.fields.find((field) => field.name === name)?.label ?? name;
      const short = (value: unknown) => {
        const text =
          value === null || value === undefined || value === "" ? "blank" : String(value);
        return text.length > 40 ? `${text.slice(0, 40)}…` : text;
      };
      return `${label}: ${short(before[name])} → ${short(after[name])}`;
    })
    .join("; ");
}

/** A list of changes, newest first, each with an Undo button while it can still be undone. */
export function ChangeList({
  changes,
  undo,
  showRecord = true,
}: {
  changes: Change[];
  undo: (changeId: number) => Promise<void>;
  showRecord?: boolean;
}) {
  if (!changes.length) {
    return <p className="text-fg-muted text-sm">No changes recorded yet.</p>;
  }
  // Only the newest live change to each record can be undone.
  const undoable = new Set<number>();
  const seen = new Set<string>();
  for (const change of changes) {
    const key = `${change.table_name}:${change.record_id}`;
    if (seen.has(key) || change.undone_at) continue;
    seen.add(key);
    undoable.add(change.id);
  }

  return (
    <ul className="divide-line border-line divide-y rounded-xl border text-sm">
      {changes.map((change) => {
        const entity = entityForTable(change.table_name);
        const name = change.label ?? `#${change.record_id}`;
        return (
          <li
            key={change.id}
            className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
          >
            <div className="grid min-w-0 gap-0.5">
              <p className={change.undone_at ? "text-fg-muted line-through" : ""}>
                {showRecord && entity ? (
                  <>
                    {entity.singular}{" "}
                    {change.action === "delete" ? (
                      <strong>{name}</strong>
                    ) : (
                      <Link
                        className="text-lake hover:underline"
                        href={`/admin/${entity.key}/${change.record_id}`}
                      >
                        {name}
                      </Link>
                    )}{" "}
                  </>
                ) : null}
                {VERB[change.action]}
                {change.author ? ` by ${change.author}` : ""}
              </p>
              {fields(change) ? (
                <p className="text-fg-muted break-words">{fields(change)}</p>
              ) : null}
              <p className="text-fg-subtle text-xs">
                {change.created_at.slice(0, 16).replace("T", " ")} UTC
                {change.undone_at ? " · undone" : ""}
              </p>
            </div>
            {undoable.has(change.id) ? (
              <form action={undo.bind(null, change.id)}>
                <button
                  type="submit"
                  className="border-line hover:border-line-strong rounded-full border px-3 py-1 text-xs"
                >
                  Undo
                </button>
              </form>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
