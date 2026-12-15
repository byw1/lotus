import "server-only";

import { headers } from "next/headers";

import { site } from "@/config/site";

/**
 * The site's address as the committee member reached it, for links that go
 * out by email. Before the festival's domain points at the Worker, that is
 * the workers.dev address, which is the one that works.
 */
export async function baseUrl(): Promise<string> {
  const list = await headers();
  const host = list.get("host");
  if (!host) return site.url;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${local ? "http" : "https"}://${host}`;
}
