"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function Message() {
  const done = useSearchParams().get("done");
  if (!done) return null;
  return (
    <p role="status" className="bg-lake-soft mb-4 rounded-lg px-4 py-2 text-sm">
      {done.slice(0, 200)}
    </p>
  );
}

/** A one-line confirmation after an action, passed as ?done=… on the page it lands on. */
export function Flash() {
  return (
    <Suspense>
      <Message />
    </Suspense>
  );
}
