"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { signUpForShift } from "@/lib/crm/people";
import { getDb } from "@/lib/db";
import type { FormState } from "@/lib/form-state";
import { clientKey, limits, rateLimit } from "@/lib/rate-limit";
import { checkSubmission } from "@/lib/spam";
import { fieldErrors } from "@/lib/validation";

/**
 * Public shift sign-up. Intentionally public, like every action in
 * `src/app/actions.ts`, with the same rate limit and spam checks. Only shifts
 * marked open for sign-up can be taken, and a full shift refuses.
 */

const schema = z.object({
  contactName: z.string().trim().min(1, { message: "Your name is required." }).max(120),
  email: z
    .string()
    .trim()
    .min(1, { message: "Email address is required." })
    .max(254)
    .email({ message: "That does not look like an email address." })
    .toLowerCase(),
  phone: z.string().trim().max(40).optional(),
  shiftIds: z
    .array(z.coerce.number().int().positive())
    .min(1, { message: "Choose at least one shift." })
    .max(6, { message: "Choose up to six shifts at a time." }),
  ageOk: z.literal(true, { message: "Volunteers must be 14 or older." }),
  under18: z.boolean().optional(),
  homepage: z.string().optional(),
  startedAt: z.coerce.number().optional(),
  turnstileToken: z.string().optional(),
});

export async function signUpForShifts(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const raw = {
    contactName: text("contactName"),
    email: text("email"),
    phone: text("phone") || undefined,
    shiftIds: formData.getAll("shiftIds").filter((value) => typeof value === "string"),
    ageOk: formData.get("ageOk") === "on",
    under18: formData.get("under18") === "on",
    homepage: text("homepage"),
    startedAt: text("startedAt") || undefined,
    turnstileToken: text("turnstileToken") || undefined,
  };
  const values = {
    contactName: raw.contactName,
    email: raw.email,
    phone: raw.phone ?? "",
    shiftIds: raw.shiftIds.join(","),
  };

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      errors: fieldErrors(parsed.error),
      values,
    };
  }

  const ip = clientKey(await headers());
  const limited = await rateLimit(`shifts:${ip}`, limits.application);
  if (!limited.success) {
    return {
      status: "error",
      message: "Too many sign-ups from here. Please wait a few minutes.",
      values,
    };
  }
  const spam = await checkSubmission({
    honeypot: parsed.data.homepage,
    startedAt: parsed.data.startedAt,
    turnstileToken: parsed.data.turnstileToken,
    remoteIp: ip,
  });
  if (!spam.ok) return { status: "success", message: "Thank you — you are signed up." };

  const db = await getDb().catch(() => null);
  if (!db) {
    return {
      status: "error",
      message: "Shift sign-up is not available right now. Please use the volunteer form instead.",
      values,
    };
  }

  const problems: string[] = [];
  let signedUp = 0;
  for (const shiftId of [...new Set(parsed.data.shiftIds)]) {
    const result = await signUpForShift(
      db,
      shiftId,
      {
        name: parsed.data.contactName,
        email: parsed.data.email,
        phone: parsed.data.phone || null,
        under18: parsed.data.under18,
        source: "Website shift sign-up",
      },
      { publicOnly: true },
    );
    if (result.ok) signedUp += 1;
    else problems.push(result.message);
  }

  if (!signedUp) return { status: "error", message: problems[0], values };
  return {
    status: "success",
    message: `You are signed up for ${signedUp} shift${signedUp === 1 ? "" : "s"}${
      problems.length
        ? `, but ${problems.length} could not be taken (${problems[0].toLowerCase()})`
        : ""
    }. The volunteer team will email a reminder before the festival. Check in at the volunteer table when you arrive.`,
  };
}
