import { useState } from "react";
import type { ShiftPlan } from "@/lib/plan";
import type { PermitVisual, PlantUnit } from "@/lib/types";

const HASH_SHOWN = 12;

export interface WindReceipt {
  stoppedCodes: string[];
  auditHash: string;
}

interface CommitWindProps {
  unit: PlantUnit;
  plan: ShiftPlan;
  hotWork: PermitVisual | null;
  clashCount: number;
  onCommit: () => Promise<WindReceipt>;
}

function consequence(plan: ShiftPlan, hotWork: PermitVisual | null, clashCount: number): string {
  if (clashCount > 0) return "Puts every permit this wind makes unsafe on stop work.";
  const saved = [plan.blanket && "fire blanket", plan.movedWindow && "safe slot"].filter((m) => typeof m === "string");
  return saved.length > 0 && hotWork
    ? `Saves the ${saved.join(" and ")} on ${hotWork.ptwCode}, then the wind.`
    : "No permit is affected at this wind.";
}

export function CommitWind({ unit, plan, hotWork, clashCount, onCommit }: CommitWindProps) {
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<WindReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  const commit = async () => {
    setSaving(true);
    setError(null);
    try {
      setReceipt(await onCommit());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The wind shift was not saved. Try again.");
    }
    setSaving(false);
  };

  return (
    <div aria-live="polite">
      {plan.windDeg !== unit.wind_deg && (
        <div className="mt-2">
          <button type="button" className={`${clashCount > 0 ? "btn-danger" : "btn-primary"} w-full`} disabled={saving} onClick={commit}>
            {saving ? "Committing" : "Commit wind shift"}
          </button>
          <p className="mt-1.5 text-[11.5px] text-muted">{consequence(plan, hotWork, clashCount)}</p>
          {error && <p className="mt-1.5 text-[12px] text-[#ff8080]">{error}</p>}
        </div>
      )}
      {receipt && plan.windDeg === unit.wind_deg && unit.chain_head === receipt.auditHash && (
        <div className="mt-2 border border-rule bg-canvas px-3 py-2 text-[12px]">
          <p>
            {receipt.stoppedCodes.length === 0 ? "Wind committed. No permits suspended." : (
              <>
                <span className="font-semibold text-[#ff8080]">{receipt.stoppedCodes.length} AUTO_SUSPENDED</span>{" "}
                <span className="num">{receipt.stoppedCodes.join(", ")}</span>
              </>
            )}
          </p>
          <p className="num mt-0.5 text-[11px] text-muted" title={receipt.auditHash}>sha256 {receipt.auditHash.slice(0, HASH_SHOWN)}</p>
        </div>
      )}
    </div>
  );
}
