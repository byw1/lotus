"use client";

import { useActionState } from "react";

import type { AdminFormState } from "@/app/admin/actions";
import type { FieldDef } from "@/lib/crm/entities";

/**
 * One form for every record type, generated from the entity's fields.
 *
 * Plain inputs posted to a Server Action, so it works before the JavaScript
 * has loaded; `useActionState` only adds the error messages and keeps what was
 * typed when validation fails.
 */
export function RecordForm({
  fields,
  initial,
  organizations,
  action,
  submitLabel,
}: {
  fields: readonly FieldDef[];
  initial: Record<string, string>;
  organizations: { id: number; name: string }[];
  action: (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  const values = state.values ?? initial;

  return (
    <form action={formAction} className="grid gap-5" noValidate>
      {state.status === "error" && state.message ? (
        <p role="alert" className="border-rose/40 bg-rose/5 rounded-lg border px-4 py-3 text-sm">
          {state.message}
        </p>
      ) : null}

      <div className="grid gap-5 md:grid-cols-2">
        {fields
          .filter((field) => !field.readOnly)
          .map((field) => {
            const id = `f-${field.name}`;
            const error = state.errors?.[field.name];
            const value = values[field.name] ?? "";
            const wide = field.type === "textarea";
            const describedBy =
              [field.hint ? `${id}-hint` : null, error ? `${id}-error` : null]
                .filter(Boolean)
                .join(" ") || undefined;
            const common = {
              id,
              name: field.name,
              "aria-invalid": error ? (true as const) : undefined,
              "aria-describedby": describedBy,
              className:
                "w-full rounded-lg border border-line bg-white px-3 py-2 text-[15px] focus:border-lake",
            };

            if (field.type === "bool") {
              return (
                <div
                  key={`${field.name}-${value}`}
                  className="flex items-center gap-3 self-end py-2"
                >
                  <input
                    type="checkbox"
                    id={id}
                    name={field.name}
                    defaultChecked={value === "on"}
                    className="h-5 w-5"
                  />
                  <label htmlFor={id} className="text-sm font-medium">
                    {field.label}
                  </label>
                </div>
              );
            }

            return (
              <div
                key={field.name}
                className={wide ? "grid gap-1.5 md:col-span-2" : "grid gap-1.5"}
              >
                <label htmlFor={id} className="text-sm font-medium">
                  {field.label}
                  {field.required ? (
                    <span className="text-fg-muted font-normal"> (required)</span>
                  ) : null}
                </label>
                {field.type === "textarea" ? (
                  <textarea
                    {...common}
                    rows={field.name === "notes" ? 5 : 3}
                    defaultValue={value}
                  />
                ) : field.type === "select" ? (
                  <select {...common} defaultValue={value}>
                    {field.required || field.defaultValue ? null : <option value="">—</option>}
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : field.type === "organization" ? (
                  <select {...common} defaultValue={value}>
                    <option value="">{field.required ? "Choose…" : "—"}</option>
                    {organizations.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    {...common}
                    type={
                      field.type === "date"
                        ? "date"
                        : field.type === "email"
                          ? "email"
                          : field.type === "tel"
                            ? "tel"
                            : field.type === "year"
                              ? "number"
                              : "text"
                    }
                    inputMode={
                      field.type === "money" ? "decimal" : field.type === "url" ? "url" : undefined
                    }
                    placeholder={field.type === "money" ? "0" : undefined}
                    defaultValue={value}
                  />
                )}
                {field.hint ? (
                  <p id={`${id}-hint`} className="text-fg-muted text-xs">
                    {field.hint}
                  </p>
                ) : null}
                {error ? (
                  <p id={`${id}-error`} role="alert" className="text-rose text-sm">
                    {error}
                  </p>
                ) : null}
              </div>
            );
          })}
      </div>

      <div>
        <button
          type="submit"
          disabled={pending}
          className="bg-lake-solid hover:bg-lake-deep rounded-full px-6 py-2.5 text-sm font-medium text-white disabled:opacity-70"
        >
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
