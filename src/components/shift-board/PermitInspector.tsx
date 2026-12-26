import { ChevronDown, ChevronUp } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Switch } from "@/components/Switch";
import { backendConfigured, deleteWorkspacePermit, updateWorkspacePermit } from "@/lib/amplify";
import { compassLabel } from "@/lib/geometry";
import { HAZARD_LABEL } from "@/lib/hazards";
import { BLANKET_DECK, canHoldBlanket, fetchAuditEvents, fetchPermitTokens } from "@/lib/plan";
import type { AuditEventRow, PermitTokenRow, PermitVisual, PlantUnit } from "@/lib/types";
import { type Refusal, toRefusal, WriteRefused } from "./WriteRefused";

export type InspectorTab = "tuple" | "audit";

const TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: "tuple", label: "4D SQL tuple" },
  { id: "audit", label: "Audit chain" },
];

const HASH_SHOWN = 8;

type Rows<T> = { load: () => Promise<T[]>; rows: T[] | null };

/** Rows from the newest `load`. `undefined` while it runs, `null` when it failed. */
function useRows<T>(load: () => Promise<T[]>): T[] | null | undefined {
  const [result, setResult] = useState<Rows<T> | null>(null);
  useEffect(() => {
    let active = true;
    load().then(
      (rows) => active && setResult({ load, rows }),
      () => active && setResult({ load, rows: null })
    );
    return () => {
      active = false;
    };
  }, [load]);
  return result?.load === load ? result.rows : undefined;
}

function Note({ children }: { children: ReactNode }) {
  return <p className="px-4 py-3 text-[12px] text-muted">{children}</p>;
}

function Literal({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="border-t border-rule px-4 py-1.5">
      <dt className="num text-[10.5px] text-muted">{name}</dt>
      <dd className="num mt-0.5 text-[10.5px] leading-snug">{children}</dd>
    </div>
  );
}

/** Lets a range or box literal wrap only between its two bounds. */
function Bounds({ literal }: { literal: string }) {
  return literal.split(/(?<=,)(?=["(])/).map((bound) => <span key={bound} className="inline-block">{bound}</span>);
}

function noTokens(permit: PermitVisual): string {
  return permit.status === "AUTO_SUSPENDED"
    ? `${permit.ptwCode} is on stop work, so PostgreSQL released its exclusion rows.`
    : `No rule restricts ${HAZARD_LABEL[permit.hazardType].toLowerCase()}, so ${permit.ptwCode} holds no exclusion rows.`;
}

function Tuple({ unit, permit }: { unit: PlantUnit; permit: PermitVisual }) {
  const load = useCallback(() => fetchPermitTokens(unit.id, permit.id), [unit, permit.id]);
  const tokens = useRows<PermitTokenRow>(load);
  if (tokens === undefined) return <Note>Reading permit_conflict_tokens</Note>;
  if (tokens === null) return <Note>The exclusion rows did not load.</Note>;
  if (tokens.length === 0) return <Note>{noTokens(permit)}</Note>;

  const rules = [...new Set(tokens.map((t) => t.rule_id))].map((rule) => tokens.filter((t) => t.rule_id === rule));
  const [cells] = rules;
  return (
    <>
      <table className="w-full text-left text-[11px]">
        <thead className="text-muted">
          <tr className="[&>th]:py-1.5 [&>th]:font-normal">
            <th className="num pl-4 text-[10.5px]">rule_id</th>
            <th className="num text-[10.5px]">side</th>
            <th className="pr-4 text-right">GiST</th>
          </tr>
        </thead>
        <tbody className="num">
          {rules.map((rows) => (
            <tr key={rows[0].rule_id} className="border-t border-rule [&>td]:py-1.5">
              <td className="pl-4">{rows[0].rule_id}</td>
              <td>{rows[0].role_side}</td>
              <td className="pr-4 text-right whitespace-nowrap">{rows.length} {rows.length === 1 ? "cell" : "cells"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl>
        <Literal name="z_envelope">{cells[0].z_envelope}</Literal>
        <Literal name="work_window"><Bounds literal={cells[0].work_window} /></Literal>
        <Literal name="xy_box">
          {cells.map((cell) => (
            <span key={cell.cell_index} className="grid grid-cols-[14px_1fr] py-0.5">
              <span className="text-muted">{cell.cell_index}</span>
              <span><Bounds literal={cell.xy_box} /></span>
            </span>
          ))}
        </Literal>
      </dl>
      <p className="border-t border-rule px-4 py-2 text-[11px] text-muted">
        Stored at the committed wind, <span className="num">{unit.wind_deg}° {compassLabel(unit.wind_deg)}</span>.
      </p>
    </>
  );
}

function subject({ payload }: AuditEventRow): string {
  if (typeof payload.ptw_code === "string") return payload.ptw_code;
  if (typeof payload.wind_deg === "number") return `${payload.wind_deg}°`;
  return "";
}

function AuditChain({ unit }: { unit: PlantUnit }) {
  const load = useCallback(() => fetchAuditEvents(unit.id), [unit]);
  const events = useRows<AuditEventRow>(load);
  if (events === undefined) return <Note>Reading audit_events</Note>;
  if (events === null) return <Note>The audit chain did not load.</Note>;

  const linked = events.slice(1).every((older, i) => events[i].prev_hash === older.event_hash);
  return (
    <>
      <p className="px-4 py-2 text-[11px] text-muted">
        {linked ? "SHA-256 chain intact. Newest first." : <span className="text-[#ff8080]">A link in this chain does not match.</span>}
      </p>
      <ol className="num text-[11px]">
        {events.map((event) => (
          <li key={event.id} className="border-t border-rule px-4 py-1.5">
            <p className="flex justify-between gap-2">
              <span className="truncate" title={event.event_type}>{event.event_type}</span>
              <span className="shrink-0">{subject(event)}</span>
            </p>
            <p className="mt-0.5 flex justify-between gap-2 text-[10.5px] text-muted">
              <span title={`${event.prev_hash} → ${event.event_hash}`}>
                {event.prev_hash.slice(0, HASH_SHOWN)} → <span className="text-ink">{event.event_hash.slice(0, HASH_SHOWN)}</span>
              </span>
              <time dateTime={event.created_at}>{event.created_at.slice(5, 16).replace("T", " ")} UTC</time>
            </p>
          </li>
        ))}
      </ol>
    </>
  );
}

function PermitControls({ unit, permit, onChanged }: { unit: PlantUnit; permit: PermitVisual; onChanged: () => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const blanketZ = unit.deck_heights_m[BLANKET_DECK];
  const suspended = permit.status === "AUTO_SUSPENDED";

  const save = async (write: () => Promise<{ ok: true } | ({ ok: false } & Refusal) | void>) => {
    setSaving(true);
    setRefusal(null);
    try {
      const result = await write();
      if (result && !result.ok) setRefusal(result);
      else await onChanged();
    } catch (error) {
      setRefusal(toRefusal(error));
    }
    setSaving(false);
  };
  const update = (patch: Parameters<typeof updateWorkspacePermit>[3]) =>
    save(() => updateWorkspacePermit(unit.id, permit.id, permit.ptwCode, patch));

  return (
    <div className="shrink-0">
      {canHoldBlanket(unit, permit.hazardType, permit.zTop) && (
        <Switch
          label={`Deck ${BLANKET_DECK} fire blanket`}
          detail={`${permit.savedBlanketZ === null ? "Saves to" : "Saved on"} ${permit.ptwCode}`}
          on={permit.savedBlanketZ !== null}
          disabled={saving}
          onChange={(on) => update({ fire_blanket_z_m: on ? blanketZ : null })}
        />
      )}
      <div className="flex justify-between gap-2 border-t border-rule px-4 py-2.5">
        {suspended && (
          <button type="button" className="btn-primary" disabled={saving} onClick={() => update({ status: "ACTIVE" })}>
            Re-activate permit
          </button>
        )}
        <ConfirmButton
          label="Remove"
          confirmLabel={`Remove ${permit.ptwCode}`}
          disabled={saving}
          onConfirm={() => save(() => deleteWorkspacePermit(unit.id, permit.id, permit.ptwCode))}
        />
      </div>
      {refusal && (
        <div className="px-4 pb-3">
          <WriteRefused refusal={refusal}>
            {permit.ptwCode} still overlaps an active permit in space, elevation and time at {unit.wind_deg}°
            {" "}{compassLabel(unit.wind_deg)}. PostgreSQL left it unchanged.
          </WriteRefused>
        </div>
      )}
    </div>
  );
}

interface PermitInspectorProps {
  unit: PlantUnit;
  permit: PermitVisual | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
  onChanged: () => Promise<void>;
}

export function PermitInspector({ unit, permit, open, onOpenChange, tab, onTab, onChanged }: PermitInspectorProps) {
  const selectTab = (id: InspectorTab) => {
    if (open && tab === id) {
      onOpenChange(false);
    } else {
      onTab(id);
      onOpenChange(true);
    }
  };
  return (
    <section
      aria-label="Database record"
      className={
        open
          ? `flex flex-1 basis-0 flex-col border-t border-rule max-lg:basis-auto ${unit.is_public ? "min-h-[280px]" : "min-h-[320px]"}`
          : "shrink-0 border-t border-rule"
      }
    >
      <div className={`flex shrink-0 items-stretch ${open ? "border-b border-rule" : ""}`}>
        <div role="tablist" className="grid flex-1 grid-cols-2">
          {TABS.map(({ id, label }) => {
            const active = open && tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(id)}
                className={`h-9 border-b-2 text-[12px] ${active ? "border-b-ink bg-row font-medium text-ink" : "border-b-transparent text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? "Collapse database inspector" : "Expand database inspector"}
          onClick={() => onOpenChange(!open)}
          className="grid w-9 shrink-0 place-items-center border-l border-rule text-muted hover:bg-row/60 hover:text-ink"
        >
          {open ? <ChevronDown className="size-3.5" aria-hidden="true" /> : <ChevronUp className="size-3.5" aria-hidden="true" />}
        </button>
      </div>
      {open && (
        <>
          <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto">
            {!backendConfigured ? (
              <Note>These rows live in PostgreSQL. This offline preview has no backend.</Note>
            ) : tab === "audit" ? (
              <AuditChain unit={unit} />
            ) : permit ? (
              <Tuple unit={unit} permit={permit} />
            ) : (
              <Note>No permits on this shift.</Note>
            )}
          </div>
          {tab === "tuple" && permit && !unit.is_public && (
            <PermitControls key={permit.id} unit={unit} permit={permit} onChanged={onChanged} />
          )}
        </>
      )}
    </section>
  );
}
