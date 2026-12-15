"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

/**
 * A file upload that posts to a route handler (not a Server Action, whose
 * request body is capped at 1 MB). With JavaScript it posts in the background
 * and shows any error in place; without, the form posts normally and the
 * route redirects back. Used on admin record pages and on the vendor page.
 */
export function UploadForm({
  action,
  fields,
  accept,
  label = "Upload",
  withLabel = false,
  compact = false,
}: {
  action: string;
  fields: Record<string, string>;
  accept: string;
  label?: string;
  /** Offer a description field for the file. */
  withLabel?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [state, setState] = useState<{ busy: boolean; error?: string; done?: string }>({
    busy: false,
  });

  return (
    <form
      action={action}
      method="post"
      encType="multipart/form-data"
      className={compact ? "flex flex-wrap items-center gap-2" : "grid gap-2"}
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const file = data.get("file");
        if (!(file instanceof File) || !file.size) {
          setState({ busy: false, error: "Choose a file first." });
          return;
        }
        setState({ busy: true });
        try {
          const response = await fetch(action, {
            method: "POST",
            body: data,
            headers: { "x-lotus-fetch": "1" },
          });
          const result = (await response.json().catch(() => ({}))) as { error?: string };
          if (!response.ok || result.error) {
            setState({ busy: false, error: result.error ?? "That did not upload. Try again." });
            return;
          }
          form.reset();
          setState({ busy: false, done: `${file.name} uploaded.` });
          router.refresh();
        } catch {
          setState({
            busy: false,
            error: "That did not upload. Check the connection and try again.",
          });
        }
      }}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label htmlFor={`${id}-file`} className="sr-only">
        File
      </label>
      <input
        id={`${id}-file`}
        name="file"
        type="file"
        accept={accept}
        required
        className="max-w-full text-sm file:mr-3 file:rounded-full file:border file:border-current file:bg-transparent file:px-3 file:py-1"
      />
      {withLabel ? (
        <>
          <label htmlFor={`${id}-label`} className="sr-only">
            What is it?
          </label>
          <input
            id={`${id}-label`}
            name="label"
            type="text"
            maxLength={200}
            placeholder="What is it? e.g. signed agreement"
            className="border-line rounded-md border px-3 py-1.5 text-sm"
          />
        </>
      ) : null}
      <button
        type="submit"
        disabled={state.busy}
        className="bg-lake-solid hover:bg-lake-deep w-fit rounded-full px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60"
      >
        {state.busy ? "Uploading…" : label}
      </button>
      <p aria-live="polite" className="text-sm">
        {state.error ? <span className="text-rose-deep">{state.error}</span> : state.done}
      </p>
    </form>
  );
}
