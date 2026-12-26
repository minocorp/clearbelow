import { formatHour } from "@/lib/geometry";
import { STATUS_LABEL } from "@/lib/hazards";
import type { PermitVisual, PlantUnit, WindRoseSector } from "@/lib/types";

const STATUS_COLOR: Record<PermitVisual["status"], string> = {
  CLASH: "#ef4444",
  AUTO_SUSPENDED: "#ef4444",
  SHIELDED: "#10b981",
  ACTIVE: "#94a3b8",
};

function Reading({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="px-3 py-2.5">
      <dd className="num text-[18px] leading-none font-medium" style={{ color }}>{value}</dd>
      <dt className="mt-1.5 text-[11px] leading-tight text-muted">{label}</dt>
    </div>
  );
}

interface PermitRegisterProps {
  unit: PlantUnit;
  permits: PermitVisual[];
  clashCount: number | null;
  sectors: WindRoseSector[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function PermitRegister({ unit, permits, clashCount, sectors, selectedId, onSelect }: PermitRegisterProps) {
  const safeSectors = sectors.filter((s) => s.clash_count === 0).length;
  return (
    <section aria-label="Shift permits" className="flex min-h-0 flex-col bg-rail">
      <dl className="grid grid-cols-3 divide-x divide-rule border-b border-rule">
        <Reading label="Active permits" value={String(permits.filter((p) => p.status !== "AUTO_SUSPENDED").length)} />
        <Reading
          label="4D clashes"
          value={clashCount === null ? "–" : String(clashCount)}
          color={clashCount === null ? undefined : clashCount > 0 ? "#ef4444" : "#10b981"}
        />
        <Reading label="Safe wind sectors" value={sectors.length > 0 ? `${safeSectors}/${sectors.length}` : "–"} />
      </dl>
      <h2 className="border-b border-rule px-4 py-2.5 text-[13px] font-semibold">Shift permits</h2>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {permits.map((permit) => {
          const selected = permit.id === selectedId;
          return (
            <li key={permit.id} className="border-b border-rule">
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(permit.id)}
                className={`grid w-full grid-cols-[3px_1fr] text-left ${selected ? "bg-row" : "hover:bg-row/60"}`}
              >
                <span style={{ background: STATUS_COLOR[permit.status] }} />
                <span className="block py-2 pr-3 pl-3">
                  <span className="flex justify-between text-[12px]">
                    <span className="num font-medium">{permit.ptwCode}</span>
                    <span style={{ color: STATUS_COLOR[permit.status] }}>{STATUS_LABEL[permit.status]}</span>
                  </span>
                  <span className="mt-0.5 block truncate" title={permit.title}>{permit.title}</span>
                  <span className="mt-1 grid grid-cols-[52px_88px_1fr] text-[11px] text-muted">
                    <span className="num">Deck {permit.deckIndex}</span>
                    <span className="num">{formatHour(permit.startHour)}–{formatHour(permit.endHour)}</span>
                    <span className="truncate text-right">{permit.contractor}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <footer className="space-y-2 border-t border-rule px-4 py-3 text-[11px] text-muted">
        <p>{unit.csb_citation}</p>
        {unit.chain_head && (
          <p className="flex justify-between gap-3">
            <span>Audit chain head</span>
            <span className="num" title={unit.chain_head}>{unit.chain_head.slice(0, 16)}</span>
          </p>
        )}
      </footer>
    </section>
  );
}
