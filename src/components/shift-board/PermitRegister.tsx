import { Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { backendConfigured } from "@/lib/amplify";
import { formatHour } from "@/lib/geometry";
import { STATUS_LABEL } from "@/lib/hazards";
import type { PermitVisual, PlantUnit, WindRoseSector } from "@/lib/types";
import { type InspectorTab, PermitInspector } from "./PermitInspector";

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

function PermitItem({ permit, selected, onSelect }: { permit: PermitVisual; selected: boolean; onSelect: (id: string) => void }) {
  const suspended = permit.status === "AUTO_SUSPENDED";
  return (
    <li aria-current={selected ? "true" : undefined} className="border-b border-rule last:border-b-0">
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(permit.id)}
        className={`grid w-full grid-cols-[4px_1fr] text-left transition-colors ${selected ? "bg-[#1a202b]" : "hover:bg-row/60"}`}
      >
        <span style={{ background: selected ? STATUS_COLOR[permit.status] : STATUS_COLOR[permit.status], opacity: selected ? 1 : 0.72 }} />
        <span className="block py-2 pr-3 pl-2.5">
          <span className="flex items-center justify-between text-[12px]">
            <span className={`num font-medium ${suspended ? "text-muted line-through" : selected ? "text-ink" : ""}`}>{permit.ptwCode}</span>
            <span
              className={suspended ? "rounded-[2px] border border-[#8a3036] px-1 text-[11px]" : ""}
              style={{ color: STATUS_COLOR[permit.status] }}
            >
              {STATUS_LABEL[permit.status]}
            </span>
          </span>
          <span className={`mt-0.5 block truncate text-[12.5px] ${suspended ? "text-muted" : ""}`} title={permit.title}>{permit.title}</span>
          <span className="mt-1 grid grid-cols-[52px_88px_1fr] text-[11px] text-muted">
            <span className="num">Deck {permit.deckIndex}</span>
            <span className="num">{formatHour(permit.startHour)}–{formatHour(permit.endHour)}</span>
            <span className="truncate text-right">{permit.contractor}</span>
          </span>
        </span>
      </button>
    </li>
  );
}

function UnitActions({ unit, cloning, onClone, onIssue }: Pick<PermitRegisterProps, "unit" | "cloning" | "onClone" | "onIssue">) {
  if (!backendConfigured) return null;
  if (unit.is_public) {
    return (
      <button type="button" className="btn" title="Clone into your private RLS workspace" disabled={cloning} onClick={onClone}>
        {cloning ? "Cloning" : "Clone"}
      </button>
    );
  }
  return (
    <span className="flex items-center gap-3">
      <span className="flex items-center gap-1 text-[11px] text-muted" title="Row level security limits this unit to your account">
        <Lock className="size-3" aria-hidden="true" />
        Private
      </span>
      <button type="button" className="btn" onClick={onIssue}>+ Permit</button>
    </span>
  );
}

interface PermitRegisterProps {
  unit: PlantUnit;
  permits: PermitVisual[];
  clashCount: number | null;
  sectors: WindRoseSector[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  inspectorOpen: boolean;
  onInspectorOpen: (open: boolean) => void;
  tab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
  cloning: boolean;
  onClone: () => void;
  onIssue: () => void;
  onDeleteUnit: () => Promise<void>;
  onChanged: () => Promise<void>;
  problem: string | null;
}

export function PermitRegister(props: PermitRegisterProps) {
  const {
    unit, permits, clashCount, sectors, selectedId, onSelect,
    inspectorOpen, onInspectorOpen, tab, onTab, onDeleteUnit, onChanged, problem,
  } = props;
  const safeSectors = sectors.filter((s) => s.clash_count === 0).length;
  const [deleting, setDeleting] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>("[aria-current]");
    if (!box || !row) return;
    const top = row.offsetTop - box.offsetTop;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + row.offsetHeight - box.clientHeight;
  }, [selectedId, permits.length]);

  return (
    <section aria-label="Shift permits" className="flex min-h-0 flex-col bg-rail">
      <dl className="grid shrink-0 grid-cols-3 divide-x divide-rule border-b border-rule">
        <Reading label="Active permits" value={String(permits.filter((p) => p.status !== "AUTO_SUSPENDED").length)} />
        <Reading
          label="4D clashes"
          value={clashCount === null ? "–" : String(clashCount)}
          color={clashCount === null ? undefined : clashCount > 0 ? "#ef4444" : "#10b981"}
        />
        <Reading label="Safe wind sectors" value={sectors.length > 0 ? `${safeSectors}/${sectors.length}` : "–"} />
      </dl>
      <header className="flex min-h-[46px] shrink-0 items-center justify-between border-b border-rule py-1.5 pr-3 pl-4">
        <h2 className="text-[13px] font-semibold">Shift permits</h2>
        <UnitActions {...props} />
      </header>
      {problem && <p role="alert" className="shrink-0 border-b border-[#6b2226] bg-[#2a1013] px-4 py-2 text-[12px]">{problem}</p>}
      <ul ref={list} className={`min-h-[72px] overflow-y-auto ${inspectorOpen ? "" : "flex-1"}`}>
        {permits.map((permit) => (
          <PermitItem key={permit.id} permit={permit} selected={permit.id === selectedId} onSelect={onSelect} />
        ))}
      </ul>
      <PermitInspector
        unit={unit}
        permit={permits.find((p) => p.id === selectedId) ?? null}
        open={inspectorOpen}
        onOpenChange={onInspectorOpen}
        tab={tab}
        onTab={onTab}
        onChanged={onChanged}
      />
      <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-rule px-4 py-2 text-[11px] text-muted">
        <p>{unit.csb_citation}</p>
        {!unit.is_public && (
          <ConfirmButton
            label="Delete"
            confirmLabel="Delete workspace"
            disabled={deleting}
            onConfirm={async () => {
              setDeleting(true);
              await onDeleteUnit();
              setDeleting(false);
            }}
          />
        )}
      </footer>
    </section>
  );
}
