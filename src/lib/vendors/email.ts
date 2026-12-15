import "server-only";

import { Resend } from "resend";

import { site } from "@/config/site";

/**
 * The one email this part of the back office sends: a vendor's link to their
 * paperwork page. It only goes when a signed-in committee member has picked
 * the address and pressed Send on the booth's page; nothing sends it on a
 * schedule. Same Resend setup as `lib/email.ts`, and like it, a console log
 * when `RESEND_API_KEY` is unset.
 */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function vendorLinkEmail(input: {
  vendorName: string;
  url: string;
  dueOn: string | null;
  items: string[];
}): { subject: string; text: string } {
  const due = input.dueOn
    ? `Everything is due by ${new Date(`${input.dueOn}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}.`
    : "We will confirm the due date once the festival dates are set.";
  const text = [
    `Hello ${input.vendorName},`,
    "",
    `This is your page for the paperwork we need before the ${site.editionOrdinal} Los Angeles Lotus Festival. It shows what we have, what is still missing, and lets you upload a PDF or a photo of each one. No account needed.`,
    "",
    input.url,
    "",
    input.items.length
      ? `Still needed: ${input.items.join("; ")}.`
      : "We have everything we need from you right now.",
    due,
    "",
    "Keep this link to yourself: anyone who has it can see your checklist and add files to it.",
    "",
    `Questions? Reply to this email or write to ${site.contact.email}.`,
    "",
    "— The Los Angeles Lotus Festival team",
  ].join("\n");
  return { subject: `Your booth paperwork — ${site.editionOrdinal} Lotus Festival`, text };
}

export async function sendVendorLinkEmail(
  to: string,
  message: { subject: string; text: string },
): Promise<{ ok: boolean; skipped?: boolean }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email] RESEND_API_KEY unset. Would have sent ${to}:\n${message.text}`);
    return { ok: true, skipped: true };
  }
  const resend = new Resend(key);
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM ?? "Los Angeles Lotus Festival <onboarding@resend.dev>",
    to: [to],
    replyTo: process.env.EMAIL_TO ?? site.contact.email,
    subject: message.subject,
    text: message.text,
    html: `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#eaf3fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#13293d;">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dbe6ef;border-radius:14px;padding:28px;line-height:1.6;font-size:15px;">
${message.text
  .split("\n\n")
  .map((paragraph) =>
    /^https?:\/\//.test(paragraph)
      ? `<p style="margin:0 0 16px;"><a href="${escapeHtml(paragraph)}" style="color:#1f5f8b;font-weight:600;">Open your paperwork page</a></p>`
      : `<p style="margin:0 0 16px;white-space:pre-wrap;">${escapeHtml(paragraph)}</p>`,
  )
  .join("")}
</div></body></html>`,
    tags: [{ name: "kind", value: "vendor-link" }],
  });
  if (error) {
    console.error("[email] vendor link failed", { name: error.name, message: error.message });
    return { ok: false };
  }
  return { ok: true };
}
