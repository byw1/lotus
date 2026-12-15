"use client";

import { useActionState, useEffect, useRef } from "react";

import type { AdminFormState } from "@/app/admin/actions";
import { ACTIVITY_KINDS } from "@/lib/crm/entities";

/** Log a call, email, meeting or note in one line, right on the organization's page. */
export function ActivityForm({
  action,
}: {
  action: (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "idle" && state.message) form.current?.reset();
  }, [state]);

  const input = "border-line rounded-lg border bg-white px-3 py-2 text-sm";
  return (
    <form ref={form} action={formAction} className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <label htmlFor="activity-kind" className="sr-only">
          Kind
        </label>
        <select id="activity-kind" name="kind" defaultValue="call" className={input}>
          {ACTIVITY_KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
        <label htmlFor="activity-date" className="sr-only">
          Date
        </label>
        <input id="activity-date" name="occurred_on" type="date" className={input} />
        <label htmlFor="activity-summary" className="sr-only">
          What happened
        </label>
        <input
          id="activity-summary"
          name="summary"
          placeholder="What happened? e.g. Called marketing lead, wants the deck by Friday"
          className={`${input} min-w-64 flex-1`}
        />
        <button
          type="submit"
          disabled={pending}
          className="bg-lake-solid hover:bg-lake-deep rounded-full px-5 py-2 text-sm font-medium text-white disabled:opacity-70"
        >
          {pending ? "Logging…" : "Log it"}
        </button>
      </div>
      {state.message ? (
        <p role={state.status === "error" ? "alert" : "status"} className="text-fg-muted text-sm">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
