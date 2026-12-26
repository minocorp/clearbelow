"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { backendConfigured } from "@/lib/amplify";
import { compassLabel, formatHour, SHIFT_DATE, SHIFT_END, SHIFT_START } from "@/lib/geometry";
import { HAZARD_LABEL, RULE_LABEL, STATUS_LABEL } from "@/lib/hazards";
import {
  checkPlan,
  fetchPublicUnits,
  fetchUnitPermits,
  hotWorkPermit,
  overlapHours,
  scanPlan,
  toPermitVisuals,
  windowStartingAt,
} from "@/lib/plan";
import { PrintButton } from "./PrintButton";

export type CardQuery = Record<string, string | string[] | undefined>;

type Card = Awaited<ReturnType<typeof loadCard>>;

async function loadCard(query: CardQuery) {
  const units = await fetchPublicUnits();
  const unit = query.unit ? units.find((u) => u.slug === query.unit || u.id === query.unit) : units[0];
  if (!unit) return null;
  const permits = await fetchUnitPermits(unit.id);
  const wind = query.wind === undefined || query.wind === "" ? NaN : Number(query.wind);
  const hotWork = hotWorkPermit(permits);
  const start = typeof query.start === "string" && !Number.isNaN(Date.parse(query.start)) ? query.start : null;
  const plan = {
    windDeg: wind >= 0 && wind < 360 ? wind : unit.forecast_wind_deg,
    blanket: query.blanket === "1",
    movedWindow: hotWork && start ? windowStartingAt(hotWork, start) : null,
  };
  const [{ clashes }, { sectors }] = await Promise.all([checkPlan(unit, permits, plan), scanPlan(unit, permits, plan)]);
  return { unit, plan, clashes, sectors, permits: toPermitVisuals(unit, permits, plan, clashes), hotWork };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 break-inside-avoid">
      <h2 className="border-b border-black pb-1 text-[14px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Sheet({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-white text-[12.5px] text-black [color-scheme:light]">
      <div className="mx-auto max-w-[820px] px-5 py-6 print:max-w-none print:p-0">{children}</div>
    </main>
  );
}

/** Loads in the browser because a private unit is readable only with the signed-in session. */
export function ShiftCard({ query }: { query: CardQuery }) {
  const [card, setCard] = useState<Card | "loading" | "failed">("loading");
  useEffect(() => {
    let active = true;
    loadCard(query).then(
      (loaded) => active && setCard(loaded),
      () => active && setCard("failed")
    );
    return () => {
      active = false;
    };
  }, [query]);

  if (card === "loading") return <Sheet><p>Preparing the shift card</p></Sheet>;
  if (card === "failed" || card === null) {
    return (
      <Sheet>
        <p>
          {card === "failed"
            ? "The permit database did not answer, so there is no verified card to print. Reload this page to try again."
            : "This unit is not in your workspace. Sign in with the account that owns it, then print again."}
        </p>
        <Link href="/" className="mt-3 inline-block underline">Back to board</Link>
      </Sheet>
    );
  }

  const { unit, plan, clashes, sectors, permits, hotWork } = card;
  const clash = clashes.length > 0;
  const stopped = permits.filter((p) => p.status === "AUTO_SUSPENDED").map((p) => p.ptwCode);
  const mitigations = [
    ...permits.flatMap((p) =>
      p.fireBlanketZ === null ? [] : [`Fire blanket in place under ${p.ptwCode}, sparks stop at ${p.fireBlanketZ.toFixed(1)} m`]
    ),
    ...(plan.movedWindow && hotWork ? [`${hotWork.ptw_code} moved to a safe slot, new time shown in the table`] : []),
  ];

  return (
    <Sheet>
      <div className="mb-5 flex items-center justify-between print:hidden">
        <Link href="/" className="underline">Back to board</Link>
        <PrintButton />
      </div>
      <header className="flex items-end justify-between gap-4 border-b-4 border-black pb-3">
        <div>
          <h1 className="text-[22px] leading-tight font-semibold">Shift handover briefing</h1>
          <p className="mt-1 text-[14px]">{unit.name}</p>
        </div>
        <dl className="num grid grid-cols-[auto_auto] gap-x-3 text-right text-[12px]">
          <dt>Date</dt><dd>{SHIFT_DATE}</dd>
          <dt>Shift</dt><dd>{formatHour(SHIFT_START)}–{formatHour(SHIFT_END)}</dd>
          <dt>Wind from</dt><dd>{plan.windDeg}° {compassLabel(plan.windDeg)}</dd>
          <dt>Speed</dt><dd>{unit.wind_speed_kt} kt</dd>
        </dl>
      </header>

      <div className={`mt-4 border-2 border-black p-3 ${clash ? "bg-black text-white [print-color-adjust:exact]" : ""}`}>
        <p className="text-[18px] font-semibold">
          {clash ? `Stop work: ${clashes.length} permit ${clashes.length === 1 ? "clash" : "clashes"}` : "Clear to proceed at this wind"}
        </p>
        {stopped.length > 0 && <p className="mt-1">Stop work stays in force on <span className="num">{stopped.join(", ")}</span>.</p>}
        {clashes.map((c) => {
          const { startHour, endHour } = overlapHours(c);
          return (
            <p key={`${c.permit_a_id}${c.permit_b_id}`} className="mt-1">
              {RULE_LABEL[c.rule_id] ?? c.description}:{" "}
              <span className="num">
                {[c.permit_a_code, c.permit_b_code].sort().join(" and ")}, {formatHour(startHour)}–{formatHour(endHour)}, {c.z_overlap_min.toFixed(1)}–{c.z_overlap_max.toFixed(1)} m
              </span>
            </p>
          );
        })}
      </div>

      {mitigations.length > 0 && (
        <Section title="Mitigations in force">
          <ul className="mt-2 list-disc pl-5">{mitigations.map((m) => <li key={m}>{m}</li>)}</ul>
        </Section>
      )}

      <Section title="Permits">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-black [&>th]:py-1.5 [&>th]:pr-3 [&>th]:font-semibold">
                <th>Permit</th><th>Job</th><th>Hazard</th><th>Deck</th><th>Z range (m)</th><th>Time</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {permits.map((p) => (
                <tr key={p.id} className="border-b border-neutral-400 align-top [&>td]:py-1.5 [&>td]:pr-3">
                  <td className="num whitespace-nowrap">{p.ptwCode}</td>
                  <td>{p.title}<span className="block text-neutral-600">{p.contractor}</span></td>
                  <td>{HAZARD_LABEL[p.hazardType]}</td>
                  <td className="num">{p.deckIndex}</td>
                  <td className="num whitespace-nowrap">{(p.fireBlanketZ ?? p.zBottom).toFixed(1)}–{p.zTop.toFixed(1)}</td>
                  <td className="num whitespace-nowrap">{formatHour(p.startHour)}–{formatHour(p.endHour)}</td>
                  <td className={p.status === "CLASH" || p.status === "AUTO_SUSPENDED" ? "font-semibold" : ""}>{STATUS_LABEL[p.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Wind sectors">
        <p className="mt-2">
          {sectors.filter((s) => s.clash_count === 0).length} of {sectors.length} wind directions are safe for these permits. Stop work if the wind turns to a filled sector.
        </p>
        <ul className="num mt-2 grid grid-cols-4 border-t border-l border-black text-[11px] sm:grid-cols-8 print:grid-cols-8">
          {sectors.map((s) => (
            <li
              key={s.sector_deg}
              className={`border-r border-b border-black px-1.5 py-1 ${s.clash_count > 0 ? "bg-black font-semibold text-white [print-color-adjust:exact]" : ""}`}
            >
              <span className="block">{compassLabel(s.sector_deg)} {s.sector_deg}°</span>
              <span className="block">{s.clash_count > 0 ? "Stop" : "Safe"}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Sign-off">
        <div className="mt-8 grid grid-cols-2 gap-8">
          {["Outgoing supervisor", "Incoming supervisor"].map((who) => (
            <p key={who} className="border-t border-black pt-1">{who}</p>
          ))}
        </div>
      </Section>

      <footer className="mt-6 border-t border-black pt-2 text-[10.5px]">
        <p>{unit.csb_citation}</p>
        {backendConfigured ? (
          <p className="num mt-1 break-all">Audit chain SHA-256 {unit.chain_head}</p>
        ) : (
          <p className="mt-1 font-semibold">Offline preview. Not checked by PostgreSQL. Do not post.</p>
        )}
      </footer>
    </Sheet>
  );
}
