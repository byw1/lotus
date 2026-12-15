import type { Metadata } from "next";
import Link from "next/link";

import { entities, entityOrder } from "@/lib/crm/entities";
import { roleOf } from "@/lib/admin/auth";
import { currentAdmin } from "@/lib/admin/session";

import { CommandPalette } from "@/components/admin/CommandPalette";
import { Flash } from "@/components/admin/Flash";

import { quickFind, signOut, type QuickHit } from "./actions";

export const metadata: Metadata = {
  title: { default: "Operations", template: "%s — Lotus Festival operations" },
  robots: { index: false, follow: false },
};

/**
 * The operations backend: the festival's CRM, vendor and sponsor lists,
 * grants tracker and to-do list. Separate chrome from the public site, and
 * its own sign-in (see `lib/admin/auth.ts`).
 */
/** The palette's fixed commands: every list and board, and every "new" form. */
function paletteCommands(): QuickHit[] {
  const boards: QuickHit[] = (["sponsorships", "booths", "grants", "tasks"] as const).map(
    (key) => ({
      href: `/admin/board/${key}`,
      label: `${entities[key].plural} board`,
      detail: "",
      group: "Board",
    }),
  );
  const lists: QuickHit[] = entityOrder.map((key) => ({
    href: `/admin/${key}`,
    label: entities[key].plural,
    detail: "",
    group: "List",
  }));
  const creates: QuickHit[] = entityOrder
    .filter((key) => !entities[key].noCreate)
    .map((key) => ({
      href: `/admin/${key}/new`,
      label: `New ${entities[key].singular.toLowerCase()}`,
      detail: "",
      group: "Create",
    }));
  return [
    { href: "/admin", label: "Dashboard", detail: "", group: "Page" },
    ...boards,
    ...lists,
    ...creates,
  ];
}

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const admin = await currentAdmin();

  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <header className="border-line flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-5 py-3">
        <Link href="/admin" className="font-display text-xl">
          Lotus Festival <span className="text-fg-muted">operations</span>
        </Link>
        {admin ? (
          <form role="search" action="/admin/search" className="min-w-48 flex-1 md:max-w-md">
            <label htmlFor="global-search" className="sr-only">
              Search everything
            </label>
            <input
              id="global-search"
              name="q"
              type="search"
              placeholder="Search everything…"
              className="border-line w-full rounded-full border px-4 py-1.5 text-sm"
            />
          </form>
        ) : null}
        {admin ? (
          <div className="ml-auto flex items-center gap-4 text-sm">
            <CommandPalette commands={paletteCommands()} find={quickFind} />
            <span className="text-fg-muted">
              {admin}
              {roleOf(admin) === "admin" ? "" : ` · ${roleOf(admin)}`}
            </span>
            <form action={signOut}>
              <button type="submit" className="text-lake underline-offset-4 hover:underline">
                Sign out
              </button>
            </form>
          </div>
        ) : null}
      </header>
      <div className="flex flex-1 flex-col md:flex-row">
        {admin ? (
          <nav
            aria-label="Operations"
            className="border-line bg-bg-sunken/40 border-b md:w-56 md:border-r md:border-b-0"
          >
            <ul className="flex flex-wrap gap-1 p-3 text-sm md:flex-col">
              <li>
                <Link href="/admin" className="hover:bg-lake-soft block rounded-md px-3 py-1.5">
                  Dashboard
                </Link>
              </li>
              {(["sponsorships", "booths", "grants", "tasks"] as const).map((key) => (
                <li key={`board-${key}`}>
                  <Link
                    href={`/admin/board/${key}`}
                    className="hover:bg-lake-soft block rounded-md px-3 py-1.5"
                  >
                    {key === "sponsorships"
                      ? "Sponsor pipeline"
                      : key === "booths"
                        ? "Vendor board"
                        : key === "grants"
                          ? "Grants board"
                          : "Task board"}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href="/admin/history"
                  className="hover:bg-lake-soft block rounded-md px-3 py-1.5"
                >
                  Recent changes
                </Link>
              </li>
              <li>
                <Link
                  href="/admin/duplicates"
                  className="hover:bg-lake-soft block rounded-md px-3 py-1.5"
                >
                  Possible duplicates
                </Link>
              </li>
              <li>
                <Link
                  href="/admin/rollover"
                  className="hover:bg-lake-soft block rounded-md px-3 py-1.5"
                >
                  Start next year
                </Link>
              </li>
              <li aria-hidden="true" className="border-line my-1 hidden border-t md:block" />
              {entityOrder.map((key) => (
                <li key={key}>
                  <Link
                    href={`/admin/${key}`}
                    className="hover:bg-lake-soft block rounded-md px-3 py-1.5"
                  >
                    {entities[key].plural}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <main id="main" className="min-w-0 flex-1 px-5 py-6 md:px-8">
          <Flash />
          {children}
        </main>
      </div>
    </div>
  );
}
