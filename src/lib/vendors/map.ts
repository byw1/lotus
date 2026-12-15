import { BOOTH_TYPES } from "@/lib/crm/entities";

/**
 * A printable booth map: every numbered space, grouped by area, with a key.
 *
 * This is a schematic, not a survey of Echo Park Lake. It shows which number
 * is which vendor and how big each space is, in rows by area, so it can be
 * taped to a table at check-in or handed to the City with the site plan. Where
 * spaces sit on the ground is the site plan's job.
 *
 * Pure: booths in, SVG text out, so it is tested directly and served as a
 * standalone file (`/admin/vendors/map/svg`) that prints on its own.
 */

export type MapBooth = {
  booth_number: string | null;
  booth_type: string;
  booth_size: string | null;
  organization_name: string;
};

const UNIT = 44; // px per 10 feet
const GAP = 6;
const PER_ROW = 14; // units of 10 ft before a row wraps
const WIDTH = PER_ROW * (UNIT + GAP) + 40;

const ZONE_COLORS: Record<string, string> = {
  food: "#fde6d8",
  boutique: "#e4eefb",
  community: "#e3f4e8",
  sponsor: "#fbe3ec",
  "beer-garden": "#f6efd2",
  eco: "#dff3ef",
  other: "#ececec",
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** "10' × 20'" or "10x20" → how many 10-foot units wide (1 to 4). */
export function sizeUnits(size: string | null): number {
  const numbers = (size ?? "").match(/\d+/g)?.map(Number) ?? [];
  if (numbers.length < 2) return 1;
  const longest = Math.max(numbers[0], numbers[1]);
  return Math.min(4, Math.max(1, Math.round(longest / 10)));
}

/** Natural order: 2 before 10, A2 before A10. */
export function compareBoothNumbers(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function boothMapSvg(booths: MapBooth[], title: string): string {
  const numbered = booths
    .filter((booth) => booth.booth_number?.trim())
    .sort((a, b) => compareBoothNumbers(a.booth_number!, b.booth_number!));
  const unplaced = booths.filter((booth) => !booth.booth_number?.trim());

  const parts: string[] = [];
  let y = 70;

  for (const type of BOOTH_TYPES) {
    const zone = numbered.filter((booth) => booth.booth_type === type.value);
    if (!zone.length) continue;
    parts.push(
      `<text x="20" y="${y}" class="zone">${escapeXml(type.label)} · ${zone.length}</text>`,
    );
    y += 12;
    let x = 20;
    for (const booth of zone) {
      const units = sizeUnits(booth.booth_size);
      const width = units * UNIT + (units - 1) * GAP;
      if (x + width > WIDTH - 20) {
        x = 20;
        y += UNIT + GAP;
      }
      const name = escapeXml(truncate(booth.organization_name, units * 9));
      parts.push(
        `<g><title>${escapeXml(`${booth.booth_number} · ${booth.organization_name}`)}</title>` +
          `<rect x="${x}" y="${y}" width="${width}" height="${UNIT}" rx="3" fill="${ZONE_COLORS[type.value] ?? "#eee"}" stroke="#13293d" stroke-width="1.2"/>` +
          `<text x="${x + width / 2}" y="${y + 20}" class="num">${escapeXml(booth.booth_number!.trim())}</text>` +
          `<text x="${x + width / 2}" y="${y + 35}" class="name">${name}</text></g>`,
      );
      x += width + GAP;
    }
    y += UNIT + 34;
  }

  if (!numbered.length) {
    parts.push(
      `<text x="20" y="${y}" class="note">No booth has a number yet. Give booths numbers on their pages and they appear here.</text>`,
    );
    y += 30;
  }

  // The key: number → vendor, in two columns so it fits a printed page.
  if (numbered.length) {
    parts.push(`<text x="20" y="${y}" class="zone">Key</text>`);
    y += 20;
    const half = Math.ceil(numbered.length / 2);
    numbered.forEach((booth, index) => {
      const column = index < half ? 0 : 1;
      const row = column ? index - half : index;
      const x = 20 + column * (WIDTH / 2);
      parts.push(
        `<text x="${x}" y="${y + row * 17}" class="key"><tspan class="keynum">${escapeXml(booth.booth_number!.trim())}</tspan>  ${escapeXml(truncate(booth.organization_name, 48))}</text>`,
      );
    });
    y += half * 17 + 16;
  }

  if (unplaced.length) {
    parts.push(
      `<text x="20" y="${y}" class="note">Not yet numbered (${unplaced.length}): ${escapeXml(
        truncate(unplaced.map((booth) => booth.organization_name).join(", "), 160),
      )}</text>`,
    );
    y += 24;
  }

  const height = y + 10;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-label="${escapeXml(title)}">
<style>
  text { font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; fill: #13293d; }
  .title { font-size: 20px; font-weight: 600; }
  .sub { font-size: 11px; fill: #4d6a80; }
  .zone { font-size: 13px; font-weight: 600; }
  .num { font-size: 14px; font-weight: 700; text-anchor: middle; }
  .name { font-size: 8px; text-anchor: middle; }
  .key { font-size: 11px; }
  .keynum { font-weight: 700; }
  .note { font-size: 11px; fill: #4d6a80; }
</style>
<rect width="100%" height="100%" fill="#ffffff"/>
<text x="20" y="30" class="title">${escapeXml(title)}</text>
<text x="20" y="48" class="sub">Schematic: one square is a 10' × 10' space. Rows are grouped by area, not placed on the ground.</text>
${parts.join("\n")}
</svg>`;
}
