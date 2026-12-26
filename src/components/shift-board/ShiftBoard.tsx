"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { ApprovalRace } from "@/components/wind-panel/ApprovalRace";
import { WindPanel } from "@/components/wind-panel/WindPanel";
import { earliestWindow, hotWorkPermit, toClashVisuals, toPermitVisuals } from "@/lib/plan";
import { CsvAudit } from "./CsvAudit";
import { PermitRegister } from "./PermitRegister";
import { type GuideStep, QuickGuide } from "./QuickGuide";
import { ShiftTimeline } from "./ShiftTimeline";
import { StatusStrip } from "./StatusStrip";
import { TopBar } from "./TopBar";
import { useShiftPlan } from "./useShiftPlan";

const PlantViewport3D = dynamic(() => import("@/components/viewport/PlantViewport3D").then((m) => m.PlantViewport3D), {
  ssr: false,
  loading: () => <p className="grid h-full place-items-center text-muted">Loading plant model</p>,
});

export function ShiftBoard() {
  const { units, unit, permits, plan, change, hour, setHour, openUnit, failed, retry, check, sectors } = useShiftPlan();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showGistBuffer, setShowGistBuffer] = useState(true);
  const [auditing, setAuditing] = useState(false);
  const [done, setDone] = useState<ReadonlySet<GuideStep>>(new Set());

  const finish = useCallback((step: GuideStep) => setDone((steps) => new Set(steps).add(step)), []);
  const setWind = useCallback((windDeg: number) => {
    change({ windDeg });
    finish("wind");
  }, [change, finish]);

  const plant = useMemo(
    () => unit && { widthM: unit.width_m, depthM: unit.depth_m, deckHeightsM: unit.deck_heights_m },
    [unit]
  );
  const clashes = check?.clashes;
  const permitVisuals = useMemo(
    () => (unit ? toPermitVisuals(unit, permits, plan, clashes ?? []) : []),
    [unit, permits, plan, clashes]
  );
  const clashVisuals = useMemo(() => toClashVisuals(permits, clashes ?? []), [permits, clashes]);

  const hotWorkRow = hotWorkPermit(permits);
  const hotWork = permitVisuals.find((p) => p.id === hotWorkRow?.id) ?? null;
  const safeWindow = hotWorkRow && check ? earliestWindow(hotWorkRow, check.slots) : null;

  const setBlanket = (blanket: boolean) => {
    change({ blanket });
    finish("mitigate");
  };
  const setMoved = (on: boolean) => {
    change({ movedWindow: on ? safeWindow : null });
    finish("mitigate");
  };

  const printQuery = new URLSearchParams({
    unit: unit?.slug ?? "",
    wind: String(plan.windDeg),
    blanket: plan.blanket ? "1" : "0",
    ...(plan.movedWindow && { start: plan.movedWindow.slice(1).split(",")[0] }),
  });

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <TopBar
        units={units}
        unitId={unit?.id ?? null}
        onOpenUnit={(next) => {
          setSelectedId(null);
          void openUnit(next);
        }}
        latencyMs={check?.latencyMs ?? null}
        failed={failed}
        onAudit={() => setAuditing(true)}
        printHref={`/print?${printQuery}`}
      />
      <main className="grid flex-1 divide-rule max-lg:divide-y lg:min-h-0 lg:grid-cols-[300px_minmax(0,1fr)_308px] lg:divide-x">
        <div className="contents max-lg:[&>*]:order-3">
          {unit && plant ? (
            <PermitRegister
              unit={unit}
              permits={permitVisuals}
              clashCount={failed ? null : (clashes?.length ?? null)}
              sectors={sectors}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          ) : (
            <div className="bg-rail" />
          )}
        </div>
        <div className="flex min-w-0 flex-col max-lg:order-1 lg:min-h-0">
          <StatusStrip
            clashes={clashes ?? null}
            plan={check?.plan ?? plan}
            hotWork={hotWork}
            failed={failed}
            onRetry={retry}
            canMove={safeWindow !== null}
            onDeployBlanket={() => setBlanket(true)}
            onMoveToSafeSlot={() => setMoved(true)}
          />
          <div className="relative h-[350px] lg:h-auto lg:min-h-0 lg:flex-1">
            {plant && unit && (
              <PlantViewport3D
                unit={plant}
                windDeg={plan.windDeg}
                windSpeedKt={unit.wind_speed_kt}
                currentHour={hour}
                permits={permitVisuals}
                clashes={clashVisuals}
                selectedPermitId={selectedId}
                onSelectPermit={setSelectedId}
                showGistBuffer={showGistBuffer}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 lg:pointer-events-none lg:relative lg:-mt-12 lg:h-12 lg:[&>*]:pointer-events-auto">
            <label className="flex items-center gap-2 text-[12px] text-muted hover:text-ink">
              <input type="checkbox" className="accent-ink" checked={showGistBuffer} onChange={(e) => setShowGistBuffer(e.target.checked)} />
              Show PG17 8-cell buffer
            </label>
            <QuickGuide done={done} />
          </div>
          <ShiftTimeline
            permits={permitVisuals}
            clashes={clashes ?? []}
            slots={check?.slots ?? []}
            hotWorkId={hotWork?.id ?? null}
            selectedId={selectedId}
            onSelect={setSelectedId}
            hour={hour}
            onHour={setHour}
          />
        </div>
        <div className="contents max-lg:[&>*]:order-2">
          {unit ? (
            <WindPanel
              unit={unit}
              plan={plan}
              sectors={sectors}
              hotWork={hotWork}
              safeWindow={safeWindow}
              onWind={setWind}
              onBlanket={setBlanket}
              onMove={setMoved}
            >
              <ApprovalRace onRun={() => finish("race")} />
            </WindPanel>
          ) : (
            <div className="bg-rail" />
          )}
        </div>
      </main>
      {auditing && <CsvAudit windDeg={plan.windDeg} onClose={() => setAuditing(false)} />}
    </div>
  );
}
