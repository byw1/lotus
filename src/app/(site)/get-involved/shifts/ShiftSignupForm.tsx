"use client";

import { FormShell } from "@/components/forms/FormShell";
import { Checkbox, CheckboxGroup, Field, Input, type Choice } from "@/components/ui/Field";

import { signUpForShifts } from "./actions";

/** Choose open shifts and sign up for them, with the site's usual anti-spam. */
export function ShiftSignupForm({ shifts }: { shifts: Choice[] }) {
  return (
    <FormShell
      action={signUpForShifts}
      submitLabel="Sign me up"
      pendingLabel="Signing you up…"
      successTitle="You are on the schedule"
    >
      {(state) => (
        <>
          <CheckboxGroup
            legend="Shifts"
            name="shiftIds"
            options={shifts}
            required
            error={state.errors?.shiftIds}
            defaultSelected={state.values?.shiftIds?.split(",").filter(Boolean) ?? []}
          />
          <div className="grid gap-6 sm:grid-cols-2">
            <Field label="Your name" name="contactName" required error={state.errors?.contactName}>
              {(props) => (
                <Input
                  {...props}
                  name="contactName"
                  autoComplete="name"
                  defaultValue={state.values?.contactName}
                  invalid={Boolean(state.errors?.contactName)}
                  required
                />
              )}
            </Field>
            <Field label="Email" name="email" required error={state.errors?.email}>
              {(props) => (
                <Input
                  {...props}
                  name="email"
                  type="email"
                  autoComplete="email"
                  defaultValue={state.values?.email}
                  invalid={Boolean(state.errors?.email)}
                  required
                />
              )}
            </Field>
            <Field
              label="Mobile phone"
              name="phone"
              hint="So your shift lead can find you on the day."
              error={state.errors?.phone}
            >
              {(props) => (
                <Input
                  {...props}
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  defaultValue={state.values?.phone}
                  invalid={Boolean(state.errors?.phone)}
                />
              )}
            </Field>
          </div>
          <div className="grid gap-2">
            <Checkbox name="ageOk" label="I am 14 or older." required />
            {state.errors?.ageOk ? (
              <p role="alert" className="text-rose text-[13px] font-medium">
                {state.errors.ageOk}
              </p>
            ) : null}
            <Checkbox
              name="under18"
              label="I am under 18."
              description="A parent or guardian needs to sign the festival's volunteer form; the team will send it."
            />
          </div>
        </>
      )}
    </FormShell>
  );
}
