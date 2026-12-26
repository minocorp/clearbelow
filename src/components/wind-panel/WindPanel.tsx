import type { ReactNode } from "react";
import { compassLabel, formatHour, parseWorkWindowHours } from "@/lib/geometry";
import { BLANKET_DECK, type ShiftPlan } from "@/lib/plan";
import type { PermitVisual, PlantUnit, WindRoseSector } from "@/lib/types";
import { WindRose } from "./WindRose";

interface WindPanelProps {
  unit: PlantUnit;
  plan: ShiftPlan;
  sectors: WindRoseSector[];
  hotWork: PermitVisual | null;
  safeWindow: string | null;
  onWind: (deg: number) => void;
  onBlanket: (on: boolean) => void;
  onMove: (on: boolean) => void;
  children: ReactNode;
}

function Switch({ label, detail, on, disabled, onChange }: { label: string; detail: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex w-full items-center justify-between gap-3 border-t border-rule px-4 py-2.5 text-left hover:bg-row disabled:opacity-50"
    >
      <span>
        <span className="block font-medium">{label}</span>
        <span className="num mt-0.5 block text-[11px] text-muted">{detail}</span>
      </span>
      <span className={`flex h-5 w-9 shrink-0 rounded-[3px] border p-0.5 ${on ? "justify-end border-clear bg-clear/25" : "border-[#465063] bg-canvas"}`}>
        <span className={`w-3.5 rounded-[1px] ${on ? "bg-clear" : "bg-muted"}`} />
      </span>
    </button>
  );
}

function windowText(range: string): string {
  const { startHour, endHour } = parseWorkWindowHours(range);
  return `${formatHour(startHour)}–${formatHour(endHour)}`;
}

export function WindPanel({ unit, plan, sectors, hotWork, safeWindow, onWind, onBlanket, onMove, children }: WindPanelProps) {
  const presets = [
    { label: "Morning wind", deg: unit.wind_deg },
    { label: "Forecast shift", deg: unit.forecast_wind_deg },
  ];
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
      </section>
      {hotWork && (
        <section className="border-t border-rule pt-3">
          <h2 className="px-4 pb-2.5 text-[13px] font-semibold">Mitigations</h2>
          <Switch
            label={`Deck ${BLANKET_DECK} fire blanket`}
            detail={`Stops ${hotWork.ptwCode} sparks at ${unit.deck_heights_m[BLANKET_DECK].toFixed(1)} m`}
            on={plan.blanket}
            onChange={onBlanket}
          />
          <Switch
            label="Safe slot"
            detail={targetWindow ? `${plan.movedWindow ? "Runs" : "Moves"} ${hotWork.ptwCode} ${plan.movedWindow ? "at" : "to"} ${windowText(targetWindow)}` : "No free window fits this job"}
            on={plan.movedWindow !== null}
            disabled={targetWindow === null}
            onChange={onMove}
          />
        </section>
      )}
      {children}
    </aside>
  );
}
