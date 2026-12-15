import type { Metadata } from "next";
import Link from "next/link";

import { entities, entityOrder } from "@/lib/crm/entities";
import { currentAdmin } from "@/lib/admin/session";

import { signOut } from "./actions";

export const metadata: Metadata = {
  title: { default: "Operations", template: "%s — Lotus Festival operations" },
  robots: { index: false, follow: false },
};

/**
 * The operations backend: the festival's CRM, vendor and sponsor lists,
 * grants tracker and to-do list. Separate chrome from the public site, and
 * its own sign-in (see `lib/admin/auth.ts`).
 */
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
            <span className="text-fg-muted">{admin}</span>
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
                  href="/admin/program"
                  className="hover:bg-lake-soft block rounded-md px-3 py-1.5"
                >
                  Program and performers
                </Link>
              </li>
              <li>
                <Link
                  href="/admin/dragon-boats"
                  className="hover:bg-lake-soft block rounded-md px-3 py-1.5"
                >
                  Dragon boats
                </Link>
              </li>
              <li>
                <Link
                  href="/admin/volunteer-shifts"
                  className="hover:bg-lake-soft block rounded-md px-3 py-1.5"
                >
                  Volunteer shifts
                </Link>
              </li>
              <li>
                <Link
                  href="/admin/day-of"
                  className="hover:bg-lake-soft block rounded-md px-3 py-1.5"
                >
                  Festival day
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
          {children}
        </main>
      </div>
    </div>
  );
}
