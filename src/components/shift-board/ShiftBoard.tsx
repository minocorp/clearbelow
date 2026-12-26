"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApprovalRace } from "@/components/wind-panel/ApprovalRace";
import { WindPanel } from "@/components/wind-panel/WindPanel";
import {
  cloneUnitToWorkspace,
  commitWindShift,
  deleteWorkspaceUnit,
  getAuthUser,
  signOutUser,
  updateWorkspacePermit,
} from "@/lib/amplify";
import { BLANKET_DECK, canHoldBlanket, earliestWindow, hotWorkPermit, toClashVisuals, toPermitVisuals } from "@/lib/plan";
import type { AuthUser, PlantUnit } from "@/lib/types";
import { AuthDialog } from "./AuthDialog";
import { CsvAudit } from "./CsvAudit";
import { IssuePermitSheet } from "./IssuePermitSheet";
import type { InspectorTab } from "./PermitInspector";
import { PermitRegister } from "./PermitRegister";
import { ShiftTimeline } from "./ShiftTimeline";
import { StatusStrip } from "./StatusStrip";
import { TopBar } from "./TopBar";
import { type InitialBoardData, useShiftPlan } from "./useShiftPlan";

const PlantViewport3D = dynamic(() => import("@/components/viewport/PlantViewport3D").then((m) => m.PlantViewport3D), {
  ssr: false,
  loading: () => <p className="grid h-full place-items-center text-muted">Loading plant model</p>,
});

const NO_MITIGATIONS = { blanket: false, movedWindow: null };

function copyName(source: PlantUnit, units: PlantUnit[]): string {
  const taken = new Set(units.map((u) => u.name));
  let name = `${source.name} (Workspace)`;
  for (let n = 2; taken.has(name); n++) name = `${source.name} (Workspace ${n})`;
  return name;
}

const reason = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

export function ShiftBoard({ initialData }: { initialData?: InitialBoardData }) {
  const board = useShiftPlan(initialData);
  const { units, unit, permits, plan, change, hour, setHour, openUnit, reloadUnits, refresh, failed, retry, check, sectors } = board;
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [tab, setTab] = useState<InspectorTab>("tuple");
  const [showGistBuffer, setShowGistBuffer] = useState(true);
  const [auditing, setAuditing] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [signingIn, setSigningIn] = useState<{ toClone: PlantUnit | null } | null>(null);
  const [cloning, setCloning] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    getAuthUser()
      .then((u) => {
        setUser(u);
        if (u) void reloadUnits();
      })
      .catch(() => undefined);
  }, [reloadUnits]);

  const setWind = useCallback((windDeg: number) => change({ windDeg }), [change]);

  const plant = useMemo(
    () => unit && {
      widthM: unit.width_m,
      depthM: unit.depth_m,
      deckHeightsM: unit.deck_heights_m,
      variant: unit.template_slug ?? unit.slug,
    },
    // A unit's dimensions never change, and a re-read must not reset the camera.
    [unit?.id]
  );
  const clashes = check?.clashes;
  const permitVisuals = useMemo(
    () => (unit ? toPermitVisuals(unit, permits, plan, clashes ?? []) : []),
    [unit, permits, plan, clashes]
  );
  const clashVisuals = useMemo(() => toClashVisuals(permits, clashes ?? []), [permits, clashes]);
  const selectedId =
    permitVisuals.find((p) => p.id === pickedId)?.id ?? clashVisuals[0]?.permitAId ?? permitVisuals[0]?.id ?? null;

  const hotWorkRow = hotWorkPermit(permits);
  const hotWork = permitVisuals.find((p) => p.id === hotWorkRow?.id) ?? null;
  const canShield = Boolean(unit && hotWork && canHoldBlanket(unit, hotWork.hazardType, hotWork.zTop));
  const safeWindow = hotWorkRow && check ? earliestWindow(hotWorkRow, check.slots) : null;

  const setBlanket = (blanket: boolean) => change({ blanket });
  const setMoved = (on: boolean) => change({ movedWindow: on ? safeWindow : null });

  const open = async (next: PlantUnit) => {
    setPickedId(null);
    setProblem(null);
    if (next.is_public) setInspectorOpen(false);
    await openUnit(next);
  };

  const selectPermit = (id: string) => {
    setPickedId(id);
    if (unit && !unit.is_public) setInspectorOpen(true);
  };

  const clone = async (source: PlantUnit) => {
    setCloning(true);
    setProblem(null);
    try {
      const copy = await cloneUnitToWorkspace(source.id, copyName(source, units));
      await reloadUnits();
      await open(copy);
    } catch (error) {
      setProblem(reason(error, "The unit was not cloned. Try again."));
    }
    setCloning(false);
  };

  const signedIn = async (next: AuthUser) => {
    const source = signingIn?.toClone;
    setUser(next);
    setSigningIn(null);
    await (source ? clone(source) : refresh());
  };

  const signOut = async () => {
    await signOutUser().catch(() => undefined);
    setUser(await getAuthUser().catch(() => null));
    await refresh();
  };

  const deleteUnit = async () => {
    if (!unit) return;
    setProblem(null);
    try {
      await deleteWorkspaceUnit(unit.id);
      await refresh();
    } catch (error) {
      setProblem(reason(error, "The workspace was not deleted. Try again."));
    }
  };

  /** The database judges the stored permits, so mitigations on screen are saved before the wind moves. */
  const commitWind = async () => {
    if (!unit) throw new Error("No unit is open.");
    if (hotWorkRow && (plan.blanket || plan.movedWindow)) {
      const saved = await updateWorkspacePermit(unit.id, hotWorkRow.id, hotWorkRow.ptw_code, {
        ...(plan.blanket && { fire_blanket_z_m: unit.deck_heights_m[BLANKET_DECK] }),
        ...(plan.movedWindow && { work_window: plan.movedWindow }),
      });
      if (!saved.ok) throw new Error(`${hotWorkRow.ptw_code} was not updated, so the wind was not committed. ${saved.message}`);
    }
    try {
      const { suspendedPermitIds, auditHash } = await commitWindShift(unit.id, plan.windDeg);
      if (suspendedPermitIds.length > 0) setPickedId(suspendedPermitIds[0]);
      setTab("audit");
      setInspectorOpen(true);
      return {
        stoppedCodes: permits.filter((p) => suspendedPermitIds.includes(p.id)).map((p) => p.ptw_code),
        auditHash,
      };
    } finally {
      await refresh(NO_MITIGATIONS);
    }
  };

  const printQuery = new URLSearchParams({
    unit: unit?.slug ?? unit?.id ?? "",
    wind: String(plan.windDeg),
    blanket: plan.blanket ? "1" : "0",
    ...(plan.movedWindow && { start: plan.movedWindow.slice(1).split(",")[0] }),
  });

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <TopBar
        units={units}
        unitId={unit?.id ?? null}
        onOpenUnit={open}
        latencyMs={check?.latencyMs ?? null}
        failed={failed}
        onAudit={() => setAuditing(true)}
        printHref={`/print?${printQuery}`}
        user={user}
        onSignIn={() => setSigningIn({ toClone: null })}
        onSignOut={signOut}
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
              onSelect={selectPermit}
              inspectorOpen={inspectorOpen}
              onInspectorOpen={setInspectorOpen}
              tab={tab}
              onTab={setTab}
              cloning={cloning}
              onClone={() => (user ? clone(unit) : setSigningIn({ toClone: unit }))}
              onIssue={() => setIssuing(true)}
              onDeleteUnit={deleteUnit}
              onChanged={refresh}
              problem={problem}
            />
          ) : (
            <div className="bg-rail" />
          )}
        </div>
        <div className="flex min-w-0 flex-col max-lg:order-1 lg:min-h-0">
          <StatusStrip
            unit={unit}
            clashes={clashes ?? null}
            plan={check?.plan ?? plan}
            hotWork={hotWork}
            stoppedCodes={permitVisuals.filter((p) => p.status === "AUTO_SUSPENDED").map((p) => p.ptwCode)}
            canShield={canShield}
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
                onSelectPermit={setPickedId}
                showGistBuffer={showGistBuffer}
                onShowGistBuffer={setShowGistBuffer}
              />
            )}
          </div>
          <ShiftTimeline
            permits={permitVisuals}
            clashes={clashes ?? []}
            slots={check?.slots ?? []}
            hotWorkId={hotWork?.id ?? null}
            selectedId={selectedId}
            onSelect={setPickedId}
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
              canShield={canShield}
              clashCount={clashes?.length ?? 0}
              safeWindow={safeWindow}
              onWind={setWind}
              onBlanket={setBlanket}
              onMove={setMoved}
              onCommit={commitWind}
            >
              <ApprovalRace />
            </WindPanel>
          ) : (
            <div className="bg-rail" />
          )}
        </div>
      </main>
      {auditing && <CsvAudit windDeg={plan.windDeg} onClose={() => setAuditing(false)} />}
      {signingIn && (
        <AuthDialog
          purpose={
            signingIn.toClone
              ? `${signingIn.toClone.name} is copied into your private workspace as soon as you sign in.`
              : "Your workspace holds private copies of these units that only your account can read or change."
          }
          onSignedIn={signedIn}
          onClose={() => setSigningIn(null)}
        />
      )}
      {issuing && unit && (
        <IssuePermitSheet
          unit={unit}
          permits={permits}
          onIssued={(permit) => {
            setIssuing(false);
            setPickedId(permit.id);
            setTab("audit");
            setInspectorOpen(true);
            void refresh();
          }}
          onClose={() => setIssuing(false)}
        />
      )}
    </div>
  );
}
