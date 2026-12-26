import { compassLabel, formatHour } from "@/lib/geometry";
import { RULE_LABEL } from "@/lib/hazards";
import { overlapHours, type ShiftPlan } from "@/lib/plan";
import type { ClashResult, PermitVisual, PlantUnit } from "@/lib/types";

interface StatusStripProps {
  unit: PlantUnit | null;
  clashes: ClashResult[] | null;
  plan: ShiftPlan;
  hotWork: PermitVisual | null;
  stoppedCodes: string[];
  canShield: boolean;
  failed: boolean;
  onRetry: () => void;
  canMove: boolean;
  onDeployBlanket: () => void;
  onMoveToSafeSlot: () => void;
}

function clearReason(plan: ShiftPlan, hotWork: PermitVisual | null, stoppedCodes: string[]): string {
  const reasons = [];
  if (stoppedCodes.length > 0) reasons.push(`${stoppedCodes.join(", ")} ${stoppedCodes.length === 1 ? "is" : "are"} on stop work.`);
  if (hotWork?.status === "SHIELDED") reasons.push(`Fire blanket stops ${hotWork.ptwCode} sparks at ${hotWork.fireBlanketZ?.toFixed(1)} m.`);
  if (hotWork && plan.movedWindow) {
    reasons.push(`${hotWork.ptwCode} now runs ${formatHour(hotWork.startHour)}–${formatHour(hotWork.endHour)}.`);
  }
  if (reasons.length > 0) return reasons.join(" ");
  return hotWork ? "Wind carries the release away from hot work." : "No active permits overlap.";
}

function clashHeading(unit: PlantUnit | null, clash: ClashResult): string {
  const variant = unit?.template_slug ?? unit?.slug;
  if (clash.rule_id === "IGNITION_X_FLAMMABLE" && variant === "polysilicon-hcl-flange") {
    return "Hot work over toxic acid release (Anhydrous HCl)";
  }
  return RULE_LABEL[clash.rule_id] ?? clash.description;
}

export function StatusStrip(props: StatusStripProps) {
  const { unit, clashes, plan, hotWork, stoppedCodes, canShield, failed, onRetry, canMove, onDeployBlanket, onMoveToSafeSlot } = props;
  const wind = `${plan.windDeg}° ${compassLabel(plan.windDeg)}`;
  const frame = "flex min-h-[52px] flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2";

  if (failed || !clashes) {
    return (
      <div role="status" className={`${frame} border-rule bg-rail`}>
        <p>{failed ? "Clash check did not complete. Treat this shift as unverified." : "Checking this shift"}</p>
        {failed && <button type="button" className="btn" onClick={onRetry}>Check again</button>}
      </div>
    );
  }

  if (clashes.length === 0) {
    return (
      <div role="status" className={`${frame} border-[#14503d] bg-[#0b1f19]`}>
        <p>
          <span className="font-semibold text-clear">Clear at <span className="num">{wind}</span></span>
          <span className="ml-3">{clearReason(plan, hotWork, stoppedCodes)}</span>
        </p>
      </div>
    );
  }

  const [clash] = clashes;
  const { startHour, endHour } = overlapHours(clash);
  const hotWorkClashes = clashes.some((c) => c.permit_a_id === hotWork?.id || c.permit_b_id === hotWork?.id);
  const pair = [clash.permit_a_code, clash.permit_b_code].sort().join(" and ");
  return (
    <div role="status" className={`${frame} border-[#6b2226] bg-[#2a1013]`}>
      <div>
        <p className="font-semibold text-[#ff8080]">
          {clashHeading(unit, clash)}
          {clashes.length > 1 && `, and ${clashes.length - 1} more`}
        </p>
        <p className="num mt-0.5 text-[11.5px]">
          {pair}, {formatHour(startHour)}–{formatHour(endHour)}, {clash.z_overlap_min.toFixed(1)}–{clash.z_overlap_max.toFixed(1)} m
        </p>
      </div>
      {hotWorkClashes && (
        <div className="flex gap-2">
          {canShield && hotWork?.fireBlanketZ === null && (
            <button type="button" className="btn-primary" onClick={onDeployBlanket}>Deploy fire blanket</button>
          )}
          {!plan.movedWindow && (
            <button type="button" className="btn" disabled={!canMove} onClick={onMoveToSafeSlot}>Move to safe slot</button>
          )}
        </div>
      )}
    </div>
  );
}
