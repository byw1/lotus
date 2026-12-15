"use client";

import { useActionState } from "react";

import { signIn, type AdminFormState } from "../actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(signIn, {
    status: "idle",
  });
  const input =
    "w-full rounded-lg border border-line bg-white px-3 py-2 text-[15px] focus:border-lake";
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="next" value={next} />
      {state.message ? (
        <p role="alert" className="border-rose/40 bg-rose/5 rounded-lg border px-4 py-3 text-sm">
          {state.message}
        </p>
      ) : null}
      <div className="grid gap-1.5">
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state.values?.email}
          className={input}
        />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="password" className="text-sm font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={input}
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="bg-lake-solid hover:bg-lake-deep rounded-full px-6 py-2.5 text-sm font-medium text-white disabled:opacity-70"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
