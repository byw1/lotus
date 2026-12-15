"use client";

import { useState, useTransition } from "react";

import type { AdminFormState } from "@/app/admin/actions";
import type { AskResult } from "@/lib/ai/claude";

import { CopyButton } from "./CopyButton";

type Kind = "brief" | "follow_up" | "from_email" | "grant_answer";

const LABELS: Record<Kind, { button: string; input?: string; placeholder?: string }> = {
  brief: { button: "Brief me" },
  follow_up: { button: "Draft a follow-up email" },
  from_email: {
    button: "Turn an email into a log entry",
    input: "Paste the email",
    placeholder: "Paste the whole email here, including who it is from.",
  },
  grant_answer: {
    button: "Draft a grant answer",
    input: "Paste the application question",
    placeholder: "e.g. Describe your organization's mission and history (250 words max).",
  },
};

/**
 * Drafts from Claude, on a record page. A draft is only text on the screen
 * until a person copies it, edits it, or saves it to the activity log.
 */
export function AskClaude({
  kinds,
  ask,
  logIt,
}: {
  kinds: Kind[];
  ask: (kind: string, input: string) => Promise<AskResult>;
  /** Present on organization pages: saves an edited draft as an activity. */
  logIt?: (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;
}) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [input, setInput] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  const run = (next: Kind) => {
    setKind(next);
    setError("");
    setNote("");
    if (LABELS[next].input && !input.trim()) {
      setDraft("");
      return;
    }
    start(async () => {
      const result = await ask(next, input);
      if (result.ok) setDraft(result.text);
      else setError(result.message);
    });
  };

  const needsInput = kind && LABELS[kind].input;
  const button =
    "border-line hover:border-line-strong rounded-full border px-4 py-1.5 text-sm disabled:opacity-50";

  return (
    <section aria-labelledby="ask-claude" className="border-line grid gap-3 rounded-xl border p-4">
      <h2 id="ask-claude" className="font-medium">
        Ask Claude <span className="text-fg-muted font-normal">· drafts only, nothing is sent</span>
      </h2>
      <div className="flex flex-wrap gap-2">
        {kinds.map((k) => (
          <button
            key={k}
            type="button"
            disabled={pending}
            onClick={() => run(k)}
            aria-pressed={kind === k}
            className={`${button} ${kind === k ? "border-lake text-lake" : ""}`}
          >
            {LABELS[k].button}
          </button>
        ))}
      </div>

      {needsInput ? (
        <div className="grid gap-2">
          <label htmlFor="ask-input" className="text-sm font-medium">
            {LABELS[kind].input}
          </label>
          <textarea
            id="ask-input"
            rows={6}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={LABELS[kind].placeholder}
            className="border-line rounded-lg border bg-white px-3 py-2 text-sm"
          />
          <div>
            <button
              type="button"
              disabled={pending || !input.trim()}
              onClick={() => run(kind)}
              className="bg-lake-solid hover:bg-lake-deep rounded-full px-4 py-1.5 text-sm text-white disabled:opacity-50"
            >
              Draft it
            </button>
          </div>
        </div>
      ) : null}

      <p aria-live="polite" className="text-sm">
        {pending ? <span className="text-fg-muted">Claude is writing…</span> : null}
        {!pending && error ? <span className="text-rose-deep">{error}</span> : null}
      </p>

      {draft && !pending ? (
        <div className="grid gap-2">
          <label htmlFor="ask-draft" className="sr-only">
            Draft
          </label>
          <textarea
            id="ask-draft"
            rows={Math.min(18, Math.max(5, draft.split("\n").length + 1))}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="border-line rounded-lg border bg-white px-3 py-2 text-[15px]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={draft} label="Copy draft" />
            {logIt ? (
              <button
                type="button"
                className={button}
                onClick={() =>
                  start(async () => {
                    const form = new FormData();
                    form.set("kind", kind === "from_email" ? "email" : "note");
                    form.set("summary", draft);
                    const result = await logIt({ status: "idle" }, form);
                    if (result.status === "error") setError(result.message ?? "Not saved.");
                    else setNote("Saved to the activity log.");
                  })
                }
              >
                Save to activity log
              </button>
            ) : null}
            <span className="text-fg-muted text-xs" aria-live="polite">
              {note || "Check every fact and fill any [brackets] before using it."}
            </span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
