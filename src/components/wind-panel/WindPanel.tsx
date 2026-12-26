import type { ReactNode } from "react";
import { Switch } from "@/components/Switch";
import { compassLabel, formatHour, parseWorkWindowHours } from "@/lib/geometry";
import { BLANKET_DECK, type ShiftPlan } from "@/lib/plan";
import type { PermitVisual, PlantUnit, WindRoseSector } from "@/lib/types";
import { CommitWind, type WindReceipt } from "./CommitWind";
import { WindRose } from "./WindRose";

interface WindPanelProps {
  unit: PlantUnit;
  plan: ShiftPlan;
  sectors: WindRoseSector[];
  hotWork: PermitVisual | null;
  canShield: boolean;
  clashCount: number;
  safeWindow: string | null;
  onWind: (deg: number) => void;
  onBlanket: (on: boolean) => void;
  onMove: (on: boolean) => void;
  onCommit: () => Promise<WindReceipt>;
  children: ReactNode;
}

function windowText(range: string): string {
  const { startHour, endHour } = parseWorkWindowHours(range);
  return `${formatHour(startHour)}–${formatHour(endHour)}`;
}

function blanketDetail(unit: PlantUnit, hotWork: PermitVisual): string {
  if (hotWork.status === "AUTO_SUSPENDED") return `${hotWork.ptwCode} is on stop work`;
  if (hotWork.savedBlanketZ !== null) return `Saved on ${hotWork.ptwCode}`;
  return `Stops ${hotWork.ptwCode} sparks at ${unit.deck_heights_m[BLANKET_DECK].toFixed(1)} m`;
}

export function WindPanel(props: WindPanelProps) {
  const { unit, plan, sectors, hotWork, canShield, clashCount, safeWindow, onWind, onBlanket, onMove, onCommit, children } = props;
  const presets = [
    { label: unit.is_public ? "Morning wind" : "Committed", deg: unit.wind_deg },
    { label: "Forecast shift", deg: unit.forecast_wind_deg },
  ];
  const stopped = hotWork?.status === "AUTO_SUSPENDED";
  const targetWindow = plan.movedWindow ?? safeWindow;
  return (
    <aside aria-label="Wind and mitigations" className="min-h-0 overflow-y-auto bg-rail">
      <section className="px-4 pt-3 pb-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[13px] font-semibold">Wind exposure</h2>
          <span className="num text-[11px] text-muted">{unit.wind_speed_kt} kt</span>
        </div>
        <div className="mt-2.5 grid grid-cols-2 border border-rule">
          {presets.map(({ label, deg }) => (
            <button
              key={label}
              type="button"
              aria-pressed={plan.windDeg === deg}
              onClick={() => onWind(deg)}
              className={`px-2 py-1.5 text-[12px] first:border-r first:border-rule ${plan.windDeg === deg ? "bg-row text-ink" : "text-muted hover:text-ink"}`}
            >
              {label} <span className="num">({deg}°)</span>
            </button>
          ))}
        </div>
        <div className="mt-3">
          <WindRose sectors={sectors} windDeg={plan.windDeg} onWind={onWind} />
        </div>
        <p className="mt-1 flex items-baseline justify-center gap-2">
          <span className="text-[11px] text-muted">Wind from</span>
          <output className="num text-[18px] font-medium">{plan.windDeg}° {compassLabel(plan.windDeg)}</output>
        </p>
        <input
          type="range"
          className="scrubber mt-1"
          aria-label="Wind direction in degrees"
          min={0}
          max={359}
          value={plan.windDeg}
          onChange={(e) => onWind(Number(e.target.value))}
        />
        {!unit.is_public && (
          <CommitWind key={unit.id} unit={unit} plan={plan} hotWork={hotWork} clashCount={clashCount} onCommit={onCommit} />
        )}
      </section>
      {hotWork && (
        <section className="border-t border-rule pt-3">
          <h2 className="px-4 pb-2.5 text-[13px] font-semibold">Mitigations</h2>
          {canShield && (
            <Switch
              label={`Deck ${BLANKET_DECK} fire blanket`}
              detail={blanketDetail(unit, hotWork)}
              on={hotWork.fireBlanketZ !== null}
              disabled={stopped || hotWork.savedBlanketZ !== null}
              onChange={onBlanket}
            />
          )}
          <Switch
            label="Safe slot"
            detail={targetWindow ? `${plan.movedWindow ? "Runs" : "Moves"} ${hotWork.ptwCode} ${plan.movedWindow ? "at" : "to"} ${windowText(targetWindow)}` : "No free window fits this job"}
            on={plan.movedWindow !== null}
            disabled={stopped || targetWindow === null}
            onChange={onMove}
          />
        </section>
      )}
      {children}
    </aside>
  );
}
