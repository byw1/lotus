"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import type { ImportState } from "@/app/admin/actions";

export function CsvImport({
  action,
  undo,
  headings,
  listHref,
}: {
  action: (state: ImportState, formData: FormData) => Promise<ImportState>;
  undo: (batch: string) => Promise<void>;
  headings: string[];
  listHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  const [csv, setCsv] = useState("");
  const text = csv || state.csv || "";

  if (state.status === "imported") {
    return (
      <div className="grid gap-3" role="status">
        <p className="text-lg">{state.message}</p>
        <div className="flex flex-wrap gap-2">
          <Link
            href={listHref}
            className="bg-lake-solid hover:bg-lake-deep rounded-full px-5 py-2 text-sm text-white"
          >
            See them
          </Link>
          {state.batch ? (
            <form action={undo.bind(null, state.batch)}>
              <button
                type="submit"
                className="border-line hover:border-line-strong rounded-full border px-5 py-2 text-sm"
              >
                Undo this import
              </button>
            </form>
          ) : null}
        </div>
      </div>
    );
  }

  const plan = state.status === "checked" ? state.plan : undefined;
  const skipped = plan ? plan.rows.length - plan.ready : 0;

  return (
    <form action={formAction} className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="border-line hover:border-line-strong cursor-pointer rounded-full border px-4 py-1.5 text-sm">
          Choose a CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (file) setCsv(await file.text());
            }}
          />
        </label>
        <span className="text-fg-muted text-xs">or paste below</span>
      </div>
      <label htmlFor="csv" className="sr-only">
        CSV
      </label>
      <textarea
        id="csv"
        name="csv"
        rows={8}
        value={text}
        onChange={(event) => setCsv(event.target.value)}
        placeholder={headings.join(",")}
        className="border-line rounded-lg border bg-white px-3 py-2 font-mono text-xs"
      />
      {state.status === "error" ? (
        <p role="alert" className="text-rose-deep text-sm">
          {state.message}
        </p>
      ) : null}

      {plan ? (
        <div className="grid gap-3">
          <p className="text-sm">
            <strong>{plan.ready}</strong> ready to add
            {skipped ? `, ${skipped} will be skipped` : ""}
            {plan.tooMany ? " (only the first 1,000 rows are read)" : ""}.{" "}
            <span className="text-fg-muted">
              Columns:{" "}
              {plan.columns
                .map((column) => `${column.header} → ${column.field ?? "ignored"}`)
                .join(" · ")}
            </span>
          </p>
          <div className="border-line max-h-96 overflow-auto rounded-xl border">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg-sunken/60 sticky top-0">
                <tr>
                  <th className="px-3 py-2 font-medium">Row</th>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {plan.rows.map((row) => (
                  <tr key={row.line} className="border-line border-t">
                    <td className="text-fg-muted px-3 py-1.5">{row.line}</td>
                    <td className="px-3 py-1.5">{row.preview}</td>
                    <td className="px-3 py-1.5">
                      {row.values ? (
                        <span className="text-lake">Will be added</span>
                      ) : row.duplicate ? (
                        <span className="text-fg-muted">Skipped: {row.duplicate}</span>
                      ) : (
                        <span className="text-rose-deep">{row.errors?.join(" ")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          name="mode"
          value="check"
          disabled={pending || !text.trim()}
          className="border-line hover:border-line-strong rounded-full border px-5 py-2 text-sm disabled:opacity-50"
        >
          {plan ? "Check again" : "Check the file"}
        </button>
        {plan && plan.ready ? (
          <button
            type="submit"
            name="mode"
            value="import"
            disabled={pending}
            className="bg-lake-solid hover:bg-lake-deep rounded-full px-5 py-2 text-sm text-white disabled:opacity-50"
          >
            Add {plan.ready} {plan.ready === 1 ? "row" : "rows"}
          </button>
        ) : null}
      </div>
    </form>
  );
}
