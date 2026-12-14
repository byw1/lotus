import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { currentAdmin } from "@/lib/admin/session";

import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function AdminLoginPage() {
  if (await currentAdmin()) redirect("/admin");
  return (
    <div className="mx-auto grid max-w-sm gap-6 py-12">
      <div className="grid gap-2">
        <h1 className="font-display text-4xl">Sign in</h1>
        <p className="text-fg-muted text-sm">
          The festival&rsquo;s operations backend — sponsors, vendors, contacts and grants. For
          board and committee members. Ask the board chair for an account.
        </p>
      </div>
      <LoginForm />
    </div>
  );
}
