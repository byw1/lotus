"use client";

import { useState } from "react";

/** Copies text to the clipboard and says so. The text stays selectable for anyone without JS. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="border-line hover:border-line-strong rounded-full border px-4 py-1.5 text-sm"
    >
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </button>
  );
}
