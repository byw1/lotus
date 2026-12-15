import { site } from "@/config/site";
import { currentAdmin } from "@/lib/admin/session";
import { FESTIVAL_DAYS, STAGES, clockLabel } from "@/lib/crm/entities-people";
import { gapsBefore, groupSlots, listSlots, slotEnd } from "@/lib/crm/people";
import { getDb } from "@/lib/db";

/**
 * The stage manager's and emcee's run sheet for one stage and day: a plain
 * page made for paper, without the admin's navigation, so it prints on one or
 * two sheets. Times, act, how to say the name, the introduction, microphones,
 * equipment and the contact for each act.
 */

function escape(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function GET(request: Request): Promise<Response> {
  if (!(await currentAdmin())) return Response.redirect(new URL("/admin/login", request.url), 303);
  const db = await getDb();
  if (!db) return new Response("The database is not configured.", { status: 503 });

  const url = new URL(request.url);
  const yearText = url.searchParams.get("year") ?? "";
  const year = /^\d{4}$/.test(yearText) ? Number(yearText) : site.year;
  const day = url.searchParams.get("day") ?? "saturday";
  const stage = url.searchParams.get("stage") ?? "main";
  const dayLabel = FESTIVAL_DAYS.find((d) => d.value === day)?.label;
  const stageLabel = STAGES.find((s) => s.value === stage)?.label;
  if (!dayLabel || !stageLabel) return new Response("Unknown day or stage.", { status: 400 });

  const slots =
    groupSlots(await listSlots(db, year)).find(
      (group) => group.day === day && group.stage === stage,
    )?.slots ?? [];
  const gaps = gapsBefore(slots);

  const rows = slots
    .map((slot, index) => {
      const gap = gaps[index];
      const gapRow =
        index > 0 && gap !== 0
          ? `<tr class="gap"><td colspan="4">${gap > 0 ? `${gap} min changeover` : `OVERLAPS the previous act by ${-gap} min`}</td></tr>`
          : "";
      return `${gapRow}<tr>
  <td class="time">${escape(clockLabel(slot.starts_at))}<br><span>to ${escape(clockLabel(slotEnd(slot)))}</span></td>
  <td><strong>${escape(slot.performer_name)}</strong>${slot.pronunciation ? `<div class="say">Say: ${escape(slot.pronunciation)}</div>` : ""}${slot.intro_text ? `<p>${escape(slot.intro_text)}</p>` : ""}</td>
  <td>${slot.microphones ?? "?"} mic${Number(slot.microphones) === 1 ? "" : "s"}${slot.equipment ? `<p>${escape(slot.equipment)}</p>` : ""}${slot.notes ? `<p>${escape(slot.notes)}</p>` : ""}</td>
  <td>${escape(slot.contact_name)}${slot.phone ? `<br>${escape(slot.phone)}` : ""}${slot.indemnity_signed ? "" : `<div class="warn">Indemnity not received</div>`}</td>
</tr>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Run sheet: ${escape(stageLabel)}, ${escape(dayLabel)} ${year}</title>
<style>
  body { font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #111; margin: 24px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .meta { color: #555; margin: 0 0 16px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; vertical-align: top; padding: 6px 8px; border-bottom: 1px solid #ccc; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #555; }
  td.time { white-space: nowrap; font-weight: 600; width: 6.5em; }
  td.time span { font-weight: 400; color: #555; }
  td p { margin: 4px 0 0; }
  .say { font-style: italic; margin-top: 2px; }
  .warn { color: #a00; font-weight: 600; margin-top: 2px; }
  tr.gap td { color: #555; font-size: 11px; padding: 2px 8px; background: #f4f4f4; }
  tr { break-inside: avoid; }
  button { margin-bottom: 16px; }
  @media print { button { display: none; } body { margin: 0; } }
</style></head><body>
<button type="button" onclick="window.print()">Print</button>
<h1>${escape(stageLabel)} · ${escape(dayLabel)} · Lotus Festival ${year}</h1>
<p class="meta">${slots.length} act${slots.length === 1 ? "" : "s"}. Printed ${escape(new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles" }))}.</p>
<table><thead><tr><th>Time</th><th>Act and introduction</th><th>Sound and stage</th><th>Contact</th></tr></thead>
<tbody>${rows || `<tr><td colspan="4">Nothing scheduled.</td></tr>`}</tbody></table>
</body></html>`;

  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}
