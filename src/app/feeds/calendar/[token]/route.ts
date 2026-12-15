import { getDb } from "@/lib/db";
import { calendarEvents, renderCalendar, tokenMatches } from "@/lib/ops/calendar";

/**
 * The board's private calendar feed: grant deadlines, due tasks and sponsor
 * follow-ups as an ICS file that Google Calendar, Apple Calendar or Outlook
 * subscribe to. Calendar apps cannot sign in, so the secret is the URL itself:
 * `/feeds/calendar/<CALENDAR_FEED_TOKEN>` (a trailing `.ics` is allowed).
 *
 * With the token unset (or shorter than 24 characters) the feed does not
 * exist. To cut off everyone who has the link, change the token.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: RouteContext<"/feeds/calendar/[token]">) {
  const token = (await ctx.params).token.replace(/\.ics$/, "");
  if (!tokenMatches(token, process.env.CALENDAR_FEED_TOKEN?.trim())) {
    return new Response("Not found", { status: 404 });
  }

  const db = await getDb();
  if (!db) return new Response("The database is not configured", { status: 503 });

  const origin = new URL(request.url).origin;
  const body = renderCalendar(await calendarEvents(db, { origin }));
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="lotus-festival.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
