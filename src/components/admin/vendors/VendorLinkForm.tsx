"use client";

import { useActionState, useState } from "react";

import type { SendLinkState } from "@/app/admin/vendors/actions";

/**
 * Pick an address on file (or type one) and send the vendor their link. The
 * message is shown in full before anything is sent.
 */
export function VendorLinkForm({
  action,
  emails,
  preview,
}: {
  action: (state: SendLinkState, formData: FormData) => Promise<SendLinkState>;
  emails: string[];
  preview: string;
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  const [to, setTo] = useState(emails[0] ?? "other");

  return (
    <form action={formAction} className="grid gap-3 text-sm">
      <fieldset className="grid gap-1">
        <legend className="mb-1 font-medium">Send to</legend>
        {emails.map((email) => (
          <label key={email} className="flex items-center gap-2">
            <input
              type="radio"
              name="to"
              value={email}
              checked={to === email}
              onChange={() => setTo(email)}
            />
            {email}
          </label>
        ))}
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="to"
            value="other"
            checked={to === "other"}
            onChange={() => setTo("other")}
          />
          Another address
        </label>
        {to === "other" ? (
          <input
            type="email"
            name="other"
            required
            aria-label="Email address"
            placeholder="name@example.com"
            className="border-line max-w-sm rounded-md border px-3 py-1.5"
          />
        ) : null}
      </fieldset>
      <details>
        <summary className="cursor-pointer">Read the email before sending</summary>
        <pre className="bg-bg-sunken/60 mt-2 rounded-md p-3 font-sans text-xs whitespace-pre-wrap">
          {preview}
        </pre>
      </details>
      <button
        type="submit"
        disabled={pending}
        className="bg-lake-solid hover:bg-lake-deep w-fit rounded-full px-4 py-1.5 font-medium text-white disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send the link"}
      </button>
      <p aria-live="polite" className={state.status === "error" ? "text-rose-deep" : ""}>
        {state.message}
      </p>
    </form>
  );
}
