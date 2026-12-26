import Link from "next/link";
import { backendConfigured } from "@/lib/amplify";
import type { PlantUnit } from "@/lib/types";

interface TopBarProps {
  units: PlantUnit[];
  unitId: string | null;
  onOpenUnit: (unit: PlantUnit) => void;
  latencyMs: number | null;
  failed: boolean;
  onAudit: () => void;
  printHref: string;
}

function Emblem() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path d="M12 2 21 6.5 12 11 3 6.5Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3 11.5 12 16l9-4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3 16.5 12 21l9-4.5-3-1.5-6 3-6-3Z" fill="currentColor" />
    </svg>
  );
}

function BackendStatus({ latencyMs, failed }: { latencyMs: number | null; failed: boolean }) {
  if (!backendConfigured) return <span className="text-[12px] text-muted">Offline preview</span>;
  const online = !failed && latencyMs !== null;
  return (
    <span className="num flex items-center gap-2 text-[12px]" title="Round trip of the latest clash check">
      <span className={`size-1.5 rounded-full ${failed ? "bg-stop" : online ? "bg-clear" : "bg-muted"}`} />
      <span className="text-muted">PG17</span>
      <span className="min-w-[8ch] text-right">{failed ? "no reply" : online ? `${latencyMs.toFixed(1)} ms` : "connecting"}</span>
    </span>
  );
}

export function TopBar({ units, unitId, onOpenUnit, latencyMs, failed, onAudit, printHref }: TopBarProps) {
  return (
    <header className="flex flex-wrap items-center border-b border-rule bg-rail lg:h-12 lg:flex-nowrap">
      <h1 className="flex h-12 flex-1 items-center gap-2 px-4 text-[14px] font-semibold lg:w-[300px] lg:flex-none">
        <Emblem />
        ClearBelow
      </h1>
      <nav aria-label="Units" className="order-last grid w-full grid-cols-3 border-t border-rule lg:order-none lg:flex lg:h-full lg:w-auto lg:flex-1 lg:border-t-0 lg:border-l">
        {units.map((unit) => (
          <button
            key={unit.id}
            type="button"
            aria-current={unit.id === unitId ? "true" : undefined}
            onClick={() => onOpenUnit(unit)}
            className={`min-h-11 border-r border-b-2 border-r-rule px-2 text-[12px] leading-tight last:border-r-0 lg:h-full lg:px-4 lg:last:border-r ${
              unit.id === unitId ? "border-b-ink bg-row font-medium text-ink" : "border-b-transparent text-muted hover:text-ink"
            }`}
          >
            {unit.name}
          </button>
        ))}
      </nav>
      <div className="flex items-center gap-3 px-3">
        <BackendStatus latencyMs={latencyMs} failed={failed} />
        <button type="button" className="btn hidden sm:inline-flex" onClick={onAudit}>Audit CSV</button>
        <Link className="btn hidden sm:inline-flex" href={printHref}>Print shift card</Link>
      </div>
      <div className="order-last grid w-full grid-cols-2 gap-2 border-t border-rule p-2 sm:hidden">
        <button type="button" className="btn" onClick={onAudit}>Audit CSV</button>
        <Link className="btn" href={printHref}>Print shift card</Link>
      </div>
    </header>
  );
}
