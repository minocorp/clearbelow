"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="min-h-10 rounded-[3px] border border-black bg-black px-4 font-medium text-white hover:bg-neutral-800 print:hidden"
    >
      Print briefing card
    </button>
  );
}
