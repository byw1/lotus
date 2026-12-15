import "server-only";

import { Resend } from "resend";

import { site } from "@/config/site";
import { reminderText, type Reminder } from "@/lib/crm/people";

/**
 * Shift reminders for volunteers, through the same Resend account and
 * environment variables as `email.ts`. Sent only from the volunteer shifts
 * page, after a committee member has seen the list and confirmed.
 *
 * Without `RESEND_API_KEY` nothing is sent and the reminder is logged, so a
 * development copy cannot email real volunteers by accident.
 */
export async function sendVolunteerReminder(
  reminder: Reminder,
): Promise<{ ok: boolean; skipped?: boolean }> {
  const key = process.env.RESEND_API_KEY;
  const contact = process.env.EMAIL_TO ?? site.contact.email;
  const text = reminderText(reminder, `${site.editionOrdinal} Los Angeles Lotus Festival`, contact);

  if (!key) {
    console.info(`[email] RESEND_API_KEY unset. Would have reminded ${reminder.email}.`);
    return { ok: true, skipped: true };
  }

  const { error } = await new Resend(key).emails.send({
    from: process.env.EMAIL_FROM ?? "Los Angeles Lotus Festival <onboarding@resend.dev>",
    to: [reminder.email],
    replyTo: contact,
    subject: `Your volunteer shift at the ${site.editionOrdinal} Lotus Festival`,
    text,
    tags: [{ name: "kind", value: "volunteer-reminder" }],
  });
  if (error) {
    console.error("[email] volunteer reminder failed", {
      name: error.name,
      message: error.message,
    });
    return { ok: false };
  }
  return { ok: true };
}
