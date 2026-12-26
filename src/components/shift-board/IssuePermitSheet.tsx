import { type FormEvent, useState } from "react";
import { Field } from "@/components/Field";
import { Sheet } from "@/components/Sheet";
import { Switch } from "@/components/Switch";
import { createWorkspacePermit } from "@/lib/amplify";
import { compassLabel, formatHour, SHIFT_END, SHIFT_START } from "@/lib/geometry";
import { HAZARD_LABEL } from "@/lib/hazards";
import {
  blankDraft,
  clashingHotWork,
  draftEnvelope,
  draftHoldsBlanket,
  type DraftProblems,
  draftProblems,
  type PermitDraft,
  safeColdWork,
  toNewPermit,
} from "@/lib/newPermit";
import { BLANKET_DECK } from "@/lib/plan";
import type { HazardType, PermitRow, PlantUnit } from "@/lib/types";
import { type Refusal, toRefusal, WriteRefused } from "./WriteRefused";

const HOURS = Array.from({ length: (SHIFT_END - SHIFT_START) * 2 + 1 }, (_, i) => SHIFT_START + i / 2);

interface IssuePermitSheetProps {
  unit: PlantUnit;
  permits: PermitRow[];
  onIssued: (permit: PermitRow) => void;
  onClose: () => void;
}

export function IssuePermitSheet({ unit, permits, onIssued, onClose }: IssuePermitSheetProps) {
  const [draft, setDraft] = useState(() => blankDraft(permits));
  const [problems, setProblems] = useState<DraftProblems>({});
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [saving, setSaving] = useState(false);
  const clashing = clashingHotWork(unit, permits);
  const [bottom, top] = draftEnvelope(unit, draft);
  const blanketFits = draftHoldsBlanket(unit, draft);
  const shielded = draft.blanket && blanketFits;

  const edit = (patch: Partial<PermitDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setProblems({});
    setRefusal(null);
  };
  const text = (key: "ptwCode" | "title" | "contractor" | "x" | "y" | "radius") => ({
    value: draft[key],
    onChange: (e: { target: { value: string } }) => edit({ [key]: e.target.value }),
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = draftProblems(unit, permits, draft);
    setProblems(found);
    if (Object.keys(found).length > 0 || !unit.owner_id) return;
    setSaving(true);
    setRefusal(null);
    try {
      const result = await createWorkspacePermit(unit.id, unit.owner_id, toNewPermit(unit, draft));
      if (result.ok) {
        onIssued(result.permit);
        return;
      }
      setRefusal(result);
    } catch (error) {
      setRefusal(toRefusal(error));
    }
    setSaving(false);
  };

  return (
    <Sheet title={`Issue permit on ${unit.name}`} placement="right" onClose={onClose}>
      <form noValidate onSubmit={submit}>
        <div className="flex flex-wrap gap-2 border-b border-rule p-4">
          <button type="button" className="btn" disabled={!clashing} onClick={() => clashing && edit(clashing)}>
            Prefill clashing hot work
          </button>
          <button type="button" className="btn" onClick={() => edit(safeColdWork(permits))}>Prefill safe cold work</button>
        </div>
        <div className="grid grid-cols-6 gap-x-3 gap-y-4 p-4">
          <Field label="Permit number" problem={problems.ptwCode} className="col-span-6 sm:col-span-2">
            <input className="num" maxLength={24} {...text("ptwCode")} />
          </Field>
          <Field label="Contractor" problem={problems.contractor} className="col-span-6 sm:col-span-4">
            <input maxLength={80} {...text("contractor")} />
          </Field>
          <Field label="Job" problem={problems.title} className="col-span-6">
            <input maxLength={120} {...text("title")} />
          </Field>
          <Field label="Hazard" className="col-span-6 sm:col-span-3">
            <select value={draft.hazard} onChange={(e) => edit({ hazard: e.target.value as HazardType })}>
              {Object.entries(HAZARD_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>
          <Field label="Deck" className="col-span-6 sm:col-span-3">
            <select className="num" value={draft.deck} onChange={(e) => edit({ deck: Number(e.target.value) })}>
              {unit.deck_heights_m.map((z, i) => <option key={z} value={i}>Deck {i}, {z.toFixed(1)} m</option>)}
            </select>
          </Field>
          <Field label="East (m)" problem={problems.x} className="col-span-2">
            <input className="num" inputMode="decimal" {...text("x")} />
          </Field>
          <Field label="North (m)" problem={problems.y} className="col-span-2">
            <input className="num" inputMode="decimal" {...text("y")} />
          </Field>
          <Field label="Radius (m)" problem={problems.radius} className="col-span-2">
            <input className="num" inputMode="decimal" {...text("radius")} />
          </Field>
          <Field label="Start" className="col-span-3">
            <select className="num" value={draft.startHour} onChange={(e) => edit({ startHour: Number(e.target.value) })}>
              {HOURS.slice(0, -1).map((hour) => <option key={hour} value={hour}>{formatHour(hour)}</option>)}
            </select>
          </Field>
          <Field label="End" problem={problems.endHour} className="col-span-3">
            <select className="num" value={draft.endHour} onChange={(e) => edit({ endHour: Number(e.target.value) })}>
              {HOURS.slice(1).map((hour) => <option key={hour} value={hour}>{formatHour(hour)}</option>)}
            </select>
          </Field>
        </div>
        <Switch
          label={`Deck ${BLANKET_DECK} fire blanket`}
          detail={blanketFits ? `Stops sparks at ${unit.deck_heights_m[BLANKET_DECK].toFixed(1)} m` : `Only for hot work above Deck ${BLANKET_DECK}`}
          on={shielded}
          disabled={!blanketFits}
          onChange={(blanket) => edit({ blanket })}
        />
        <p className="border-t border-rule px-4 py-3 text-muted">
          Reserves{" "}
          <span className="num text-ink">{(shielded ? unit.deck_heights_m[BLANKET_DECK] : bottom).toFixed(1)}–{top.toFixed(1)} m</span>{" "}
          at the committed wind, <span className="num text-ink">{unit.wind_deg}° {compassLabel(unit.wind_deg)}</span>.
        </p>
        {refusal && (
          <div className="px-4 pb-4">
            <WriteRefused refusal={refusal}>
              PostgreSQL 17 refused the write. The GiST exclusion on <span className="num">permit_conflict_tokens</span> found an
              active permit in the same space, elevation and time, and it applies to your signed-in session like any other.
              {blanketFits && !shielded ? " Add the fire blanket or change the hours, then issue it again." : " Change the hours or the position, then issue it again."}
            </WriteRefused>
          </div>
        )}
        <footer className="sticky bottom-0 flex justify-end gap-2 border-t border-rule bg-rail p-4">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={saving}>{saving ? "Issuing" : "Issue permit"}</button>
        </footer>
      </form>
    </Sheet>
  );
}
