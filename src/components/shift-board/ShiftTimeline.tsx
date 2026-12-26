import { formatHour } from "@/lib/geometry";
import { HAZARD_COLOR } from "@/lib/hazards";
import { overlapHours, slotHours } from "@/lib/plan";
import type { ClashResult, PermitVisual, SafeSlot } from "@/lib/types";

const SHIFT_START = 6;
const SHIFT_END = 19;
const TICKS = [6, 8, 10, 12, 14, 16, 18];

const percent = (hour: number) => ((hour - SHIFT_START) / (SHIFT_END - SHIFT_START)) * 100;
const span = (start: number, end: number) => ({ left: `${percent(start)}%`, width: `${percent(end) - percent(start)}%` });

const SAFE_HATCH = "repeating-linear-gradient(135deg, rgb(16 185 129 / 0.55) 0 2px, transparent 2px 6px)";

interface ShiftTimelineProps {
  permits: PermitVisual[];
  clashes: ClashResult[];
  slots: SafeSlot[];
  hotWorkId: string | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  hour: number;
  onHour: (hour: number) => void;
}

export function ShiftTimeline({ permits, clashes, slots, hotWorkId, selectedId, onSelect, hour, onHour }: ShiftTimelineProps) {
  return (
    <section aria-label="Shift timeline" className="border-t border-rule bg-rail px-4 pt-2 pb-2">
      <div className="flex items-baseline justify-between text-[12px]">
        <h2 className="text-[13px] font-semibold">Shift timeline</h2>
        <p className="flex items-center gap-2 text-[11px] text-muted">
          <span className="h-2.5 w-5" style={{ background: SAFE_HATCH }} />
          Safe hot-work windows
        </p>
        <output className="num font-medium">{formatHour(hour)}</output>
      </div>
      <div className="grid grid-cols-[64px_1fr]">
        <span />
        <input
          type="range"
          className="scrubber"
          aria-label="Time of shift"
          aria-valuetext={formatHour(hour)}
          min={SHIFT_START}
          max={SHIFT_END}
          step={0.25}
          value={hour}
          onChange={(e) => onHour(Number(e.target.value))}
        />
        <ul className="col-span-2 grid grid-cols-subgrid">
          {permits.map((permit) => (
            <li key={permit.id} className="col-span-2 grid grid-cols-subgrid">
              <button
                type="button"
                onClick={() => onSelect(permit.id)}
                className={`num h-3.5 text-left text-[10px] leading-none ${permit.id === selectedId ? "text-ink" : "text-muted hover:text-ink"}`}
              >
                {permit.ptwCode}
              </button>
              <div className="relative mx-[5px] h-3.5 border-b border-rule/70">
                {permit.id === hotWorkId &&
                  slots.map((slot) => {
                    const { startHour, endHour } = slotHours(slot);
                    return (
                      <span key={slot.slot_start} className="absolute inset-y-0" style={{ ...span(startHour, endHour), background: SAFE_HATCH }} />
                    );
                  })}
                <span
                  className="absolute inset-y-[3px]"
                  style={{
                    ...span(permit.startHour, permit.endHour),
                    background: HAZARD_COLOR[permit.hazardType],
                    opacity: permit.id === selectedId ? 1 : 0.75,
                  }}
                />
                {clashes
                  .filter((c) => c.permit_a_id === permit.id || c.permit_b_id === permit.id)
                  .map((c) => {
                    const { startHour, endHour } = overlapHours(c);
                    return (
                      <span
                        key={`${c.permit_a_id}${c.permit_b_id}`}
                        className="absolute inset-y-[3px] border-x border-canvas bg-stop"
                        style={span(startHour, endHour)}
                      />
                    );
                  })}
                <span className="absolute inset-y-0 w-px bg-ink" style={{ left: `${percent(hour)}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <span />
        <div className="num relative mx-[5px] h-4 text-[10px] text-muted" aria-hidden="true">
          {TICKS.map((tick) => (
            <span key={tick} className={`absolute top-1 ${tick === SHIFT_START ? "" : "-translate-x-1/2"} ${tick % 4 === 0 ? "max-sm:hidden" : ""}`} style={{ left: `${percent(tick)}%` }}>
              {formatHour(tick)}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
