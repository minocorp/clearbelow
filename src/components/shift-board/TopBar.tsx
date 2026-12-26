import Link from "next/link";
import { useEffect, useRef } from "react";
import { backendConfigured } from "@/lib/amplify";
import type { AuthUser, PlantUnit } from "@/lib/types";

interface TopBarProps {
  units: PlantUnit[];
  unitId: string | null;
  onOpenUnit: (unit: PlantUnit) => void;
  latencyMs: number | null;
  failed: boolean;
  onAudit: () => void;
  printHref: string;
  user: AuthUser | null;
  onSignIn: () => void;
  onSignOut: () => void;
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

function UnitTabs({ units, unitId, onOpenUnit }: Pick<TopBarProps, "units" | "unitId" | "onOpenUnit">) {
  const current = useRef<HTMLButtonElement>(null);
  const firstPrivate = units.findIndex((u) => !u.is_public);
  useEffect(() => {
    const tab = current.current;
    const strip = tab?.parentElement;
    if (!tab || !strip) return;
    const start = tab.offsetLeft - strip.offsetLeft;
    if (start < strip.scrollLeft) strip.scrollLeft = start;
    else if (start + tab.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = start + tab.offsetWidth - strip.clientWidth;
  }, [unitId, units.length]);
  return (
    <div className="relative order-last w-full min-w-0 border-t border-rule lg:order-none lg:h-full lg:w-auto lg:flex-1 lg:border-t-0 lg:border-l">
      <nav
        aria-label="Units"
        className="flex h-full w-full min-w-0 overflow-x-auto [scrollbar-width:none]"
      >
        {units.map((unit, i) => (
          <button
            key={unit.id}
            ref={unit.id === unitId ? current : undefined}
            type="button"
            aria-current={unit.id === unitId ? "true" : undefined}
            onClick={() => onOpenUnit(unit)}
            className={`min-h-11 shrink-0 border-r border-b-2 border-r-rule px-3 text-[12px] whitespace-nowrap lg:h-full lg:px-4 ${
              i === firstPrivate ? "ml-2 border-l border-l-rule" : ""
            } ${unit.id === unitId ? "border-b-ink bg-row font-medium text-ink" : "border-b-transparent text-muted hover:text-ink"}`}
          >
            {unit.name}
          </button>
        ))}
      </nav>
      <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-rail to-transparent lg:hidden" aria-hidden="true" />
    </div>
  );
}

function Account({ user, onSignIn, onSignOut }: Pick<TopBarProps, "user" | "onSignIn" | "onSignOut">) {
  if (!backendConfigured) return null;
  if (!user) return <button type="button" className="btn" onClick={onSignIn}>Sign in</button>;
  return (
    <span className="flex items-center gap-2">
      <span className="max-w-[14ch] truncate text-[12px] max-sm:hidden" title={user.email}>{user.name || user.email?.split("@")[0]}</span>
      <button type="button" className="btn" onClick={onSignOut}>Sign out</button>
    </span>
  );
}

export function TopBar({ latencyMs, failed, onAudit, printHref, ...props }: TopBarProps) {
  return (
    <header className="flex flex-wrap items-center border-b border-rule bg-rail lg:h-12 lg:flex-nowrap">
      <h1 className="flex h-12 flex-1 items-center gap-2 px-4 text-[14px] font-semibold lg:w-[300px] lg:flex-none">
        <Emblem />
        ClearBelow
      </h1>
      <UnitTabs {...props} />
      <div className="flex shrink-0 items-center gap-2 px-3">
        <BackendStatus latencyMs={latencyMs} failed={failed} />
        <button type="button" className="btn ml-1 hidden sm:inline-flex" onClick={onAudit}>Audit CSV</button>
        <Link className="btn hidden sm:inline-flex" href={printHref} prefetch={false} title="Print the shift handover card">Print</Link>
        <Account {...props} />
      </div>
      <div className="order-last grid w-full grid-cols-2 gap-2 border-t border-rule p-2 sm:hidden">
        <button type="button" className="btn" onClick={onAudit}>Audit CSV</button>
        <Link className="btn" href={printHref} prefetch={false}>Print</Link>
      </div>
    </header>
  );
}
