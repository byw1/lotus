"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="bg-lake-solid hover:bg-lake-deep rounded-full px-4 py-1.5 font-medium text-white"
    >
      Print
    </button>
  );
}
