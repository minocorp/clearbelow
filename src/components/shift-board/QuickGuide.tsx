import { Check } from "lucide-react";

export type GuideStep = "wind" | "mitigate" | "race";

const STEPS: Array<{ id: GuideStep; label: string }> = [
  { id: "wind", label: "Turn wind" },
  { id: "mitigate", label: "Mitigate" },
  { id: "race", label: "Test ACID lock" },
];

export function QuickGuide({ done }: { done: ReadonlySet<GuideStep> }) {
  return (
    <ol className="flex divide-x divide-rule border border-rule bg-rail text-[11px]">
      {STEPS.map(({ id, label }, i) => (
        <li key={id} className={`flex items-center gap-1.5 px-2 py-1.5 ${done.has(id) ? "text-clear" : "text-muted"}`}>
          {done.has(id) ? <Check className="size-3" aria-label="Done" /> : <span className="num">{i + 1}.</span>}
          {label}
        </li>
      ))}
    </ol>
  );
}
