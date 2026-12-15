import type { ReactNode } from "react";

/**
 * Small pieces shared by the performer, dragon boat, volunteer and day-of
 * pages. Built from the same utility classes as `ui.tsx`; nothing here
 * restyles the shared components.
 */

export const inputClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-[15px] focus:border-lake";
export const smallButton =
  "rounded-full border border-line px-3 py-1 text-sm hover:border-line-strong";
export const primaryButton =
  "rounded-full bg-lake-solid px-4 py-2 text-sm font-medium text-white hover:bg-lake-deep";

/** The `?message=` an action redirected back with. */
export function Notice({ message }: { message?: string | string[] }) {
  const text = Array.isArray(message) ? message[0] : message;
  if (!text) return null;
  return (
    <p role="status" className="border-line bg-lake-soft rounded-xl border px-4 py-3 text-sm">
      {text.slice(0, 300)}
    </p>
  );
}

export function YearPicker({ year }: { year: number }) {
  return (
    <form className="flex items-end gap-2 text-sm">
      <label htmlFor="year" className="font-medium">
        Festival year
      </label>
      <input
        id="year"
        name="year"
        type="number"
        defaultValue={year}
        className="border-line w-24 rounded-lg border px-2 py-1"
      />
      <button type="submit" className={smallButton}>
        Show
      </button>
    </form>
  );
}

export function Section({
  title,
  children,
  aside,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Hidden fields every action form carries. */
export function Back({ to, year }: { to: string; year?: number }) {
  return (
    <>
      <input type="hidden" name="returnTo" value={to} />
      {year ? <input type="hidden" name="year" value={year} /> : null}
    </>
  );
}

export function yearFrom(value: unknown, fallback: number): number {
  return typeof value === "string" && /^\d{4}$/.test(value) ? Number(value) : fallback;
}
