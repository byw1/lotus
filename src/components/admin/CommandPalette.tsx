"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import type { QuickHit } from "@/app/admin/actions";

/**
 * Cmd-K (Ctrl-K on Windows): jump to any page or record, or start a new one,
 * from anywhere in the back office. Typing filters the commands at once and
 * searches the records after a short pause.
 */
export function CommandPalette({
  commands,
  find,
}: {
  commands: QuickHit[];
  find: (q: string) => Promise<QuickHit[]>;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [records, setRecords] = useState<QuickHit[]>([]);
  const [active, setActive] = useState(0);
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else {
          dialog.current?.showModal();
          input.current?.select();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) {
      setRecords([]);
      return;
    }
    const timer = setTimeout(() => start(async () => setRecords(await find(q))), 200);
    return () => clearTimeout(timer);
  }, [q, find]);

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const matching = needle
      ? commands.filter((command) => command.label.toLowerCase().includes(needle))
      : commands;
    return [...matching.slice(0, needle ? 8 : 12), ...records];
  }, [q, commands, records]);

  const go = (hit: QuickHit | undefined) => {
    if (!hit) return;
    dialog.current?.close();
    setQ("");
    router.push(hit.href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          dialog.current?.showModal();
          input.current?.select();
        }}
        className="border-line text-fg-muted hover:border-line-strong hidden rounded-full border px-3 py-1 text-xs md:inline-block"
      >
        Jump to… <kbd className="font-sans">⌘K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Jump to a page or record"
        className="border-line m-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] rounded-2xl border p-0 shadow-xl backdrop:bg-black/30"
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current?.close();
        }}
      >
        <div className="grid">
          <label htmlFor="palette-input" className="sr-only">
            Jump to
          </label>
          <input
            ref={input}
            id="palette-input"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[active] ? `palette-${active}` : undefined}
            autoComplete="off"
            value={q}
            placeholder="Type a name, a page, or “new sponsorship”…"
            onChange={(event) => {
              setQ(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((index) => Math.min(index + 1, items.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((index) => Math.max(index - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                go(items[active]);
              }
            }}
            className="border-line border-b px-4 py-3 text-base outline-none"
          />
          <ul id="palette-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
            {items.map((item, index) => (
              <li
                key={`${item.href}-${index}`}
                id={`palette-${index}`}
                role="option"
                aria-selected={index === active}
                onMouseEnter={() => setActive(index)}
                onClick={() => go(item)}
                className={`flex cursor-pointer items-baseline justify-between gap-4 rounded-lg px-3 py-2 text-sm ${index === active ? "bg-lake-soft" : ""}`}
              >
                <span className="truncate">{item.label}</span>
                <span className="text-fg-muted shrink-0 text-xs">
                  {item.detail ? `${item.detail} · ` : ""}
                  {item.group}
                </span>
              </li>
            ))}
            {!items.length ? (
              <li className="text-fg-muted px-3 py-2 text-sm">
                {pending ? "Searching…" : "Nothing matches."}
              </li>
            ) : null}
          </ul>
        </div>
      </dialog>
    </>
  );
}
