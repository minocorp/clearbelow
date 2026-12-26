import type { ReactNode } from "react";

export interface Refusal {
  isExclusion: boolean;
  code: string;
  message: string;
}

export function toRefusal(error: unknown): Refusal {
  return {
    isExclusion: false,
    code: "Not saved",
    message: error instanceof Error ? error.message : "The database did not answer. Try again.",
  };
}

/** What the database said to a refused write. `children` explains an exclusion conflict in terms of the job. */
export function WriteRefused({ refusal, children }: { refusal: Refusal; children: ReactNode }) {
  return (
    <div role="alert" className="border border-[#6b2226] bg-[#2a1013] px-3 py-2 text-[12px]">
      <p className="num font-semibold text-[#ff8080]">{refusal.isExclusion ? `409 ${refusal.code}` : refusal.code}</p>
      <p className="mt-0.5">{refusal.isExclusion ? children : refusal.message}</p>
    </div>
  );
}
