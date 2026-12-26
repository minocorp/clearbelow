import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  checkPlan,
  fetchPublicUnits,
  fetchUnitPermits,
  overlapHours,
  scanPlan,
  type ShiftPlan,
} from "@/lib/plan";
import type { ClashResult, PermitRow, PlantUnit, SafeSlot, WindRoseSector } from "@/lib/types";

const RETRY_MS = 3000;
const NOON = 12;

export interface InitialBoardData {
  units: PlantUnit[];
  unit: PlantUnit;
  permits: PermitRow[];
  clashes: ClashResult[];
  slots: SafeSlot[];
  sectors: WindRoseSector[];
  latencyMs: number;
}

type Check = Awaited<ReturnType<typeof checkPlan>> & { plan: ShiftPlan };
type Scan = Awaited<ReturnType<typeof scanPlan>>;

function permitsSig(permits: PermitRow[]): string {
  return permits.map((p) => `${p.id}:${p.status}:${p.fire_blanket_z_m ?? ""}:${p.work_window}`).join("|");
}

function checkKey(unitId: string, permits: PermitRow[], plan: ShiftPlan, attempt: number): string {
  return `${unitId}#${plan.windDeg}#${plan.blanket ? 1 : 0}#${plan.movedWindow ?? ""}#${attempt}#${permitsSig(permits)}`;
}

function scanKey(unitId: string, permits: PermitRow[], plan: ShiftPlan, attempt: number): string {
  return `${unitId}#${plan.blanket ? 1 : 0}#${plan.movedWindow ?? ""}#${attempt}#${permitsSig(permits)}`;
}

/** Runs `job` for the newest input only: one request in flight, the latest input queued behind it. */
function useLatest<T>(job: (() => Promise<T>) | null, onResult: (result: T) => void, onError: () => void) {
  const queued = useRef<(() => Promise<T>) | null>(null);
  const busy = useRef(false);
  useEffect(() => {
    queued.current = job;
    if (!job || busy.current) return;
    const drain = async () => {
      busy.current = true;
      while (queued.current) {
        const next = queued.current;
        queued.current = null;
        try {
          onResult(await next());
        } catch {
          if (!queued.current) onError();
        }
      }
      busy.current = false;
    };
    void drain();
  }, [job, onResult, onError]);
}

function openingHour(clashes: ClashResult[]): number {
  const overlap = clashes.length > 0 ? overlapHours(clashes[0]) : null;
  return overlap ? (overlap.startHour + overlap.endHour) / 2 : NOON;
}

export function useShiftPlan(initialData?: InitialBoardData) {
  const initialPlan: ShiftPlan = initialData
    ? { windDeg: initialData.unit.forecast_wind_deg, blanket: false, movedWindow: null }
    : { windDeg: 0, blanket: false, movedWindow: null };

  const [units, setUnits] = useState<PlantUnit[]>(() => initialData?.units ?? []);
  const [unit, setUnit] = useState<PlantUnit | null>(() => initialData?.unit ?? null);
  const [permits, setPermits] = useState<PermitRow[]>(() => initialData?.permits ?? []);
  const [plan, setPlan] = useState<ShiftPlan>(() => initialPlan);
  const [hour, setHour] = useState<number>(() => (initialData ? openingHour(initialData.clashes) : NOON));
  const [check, setCheck] = useState<Check | null>(() =>
    initialData
      ? {
          unitId: initialData.unit.id,
          clashes: initialData.clashes,
          slots: initialData.slots,
          latencyMs: initialData.latencyMs,
          plan: initialPlan,
        }
      : null
  );
  const [scan, setScan] = useState<Scan | null>(() =>
    initialData ? { unitId: initialData.unit.id, sectors: initialData.sectors } : null
  );
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const requestedUnit = useRef<PlantUnit | null>(initialData?.unit ?? null);
  const settledCheckKey = useRef<string | null>(
    initialData ? checkKey(initialData.unit.id, initialData.permits, initialPlan, 0) : null
  );
  const settledScanKey = useRef<string | null>(
    initialData ? scanKey(initialData.unit.id, initialData.permits, initialPlan, 0) : null
  );

  /** Opens a unit at its forecast wind, or keeps `kept` when the same unit is being re-read. */
  const openUnit = useCallback(async (next: PlantUnit, kept?: ShiftPlan) => {
    requestedUnit.current = next;
    try {
      const rows = await fetchUnitPermits(next.id);
      const opening = kept ?? { windDeg: next.forecast_wind_deg, blanket: false, movedWindow: null };
      const [first, rose] = await Promise.all([
        checkPlan(next, rows, opening),
        scanPlan(next, rows, { windDeg: 0, blanket: opening.blanket, movedWindow: opening.movedWindow }),
      ]);
      if (requestedUnit.current !== next) return;
      settledCheckKey.current = checkKey(next.id, rows, opening, attempt);
      settledScanKey.current = scanKey(next.id, rows, opening, attempt);
      setUnit(next);
      setPermits(rows);
      setPlan(opening);
      setCheck({ ...first, plan: opening });
      setScan(rose);
      if (!kept) {
        setHour(openingHour(first.clashes));
      }
      setFailed(false);
    } catch {
      if (requestedUnit.current === next) setFailed(true);
    }
  }, [attempt]);

  useEffect(() => {
    if (units.length > 0) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    fetchPublicUnits()
      .then((rows) => {
        if (!active) return;
        setUnits(rows);
        if (rows.length > 0) void openUnit(rows[0]);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
        timer = setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
      });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [units.length, attempt, openUnit]);

  const { windDeg, blanket, movedWindow } = plan;
  const checkJob = useMemo(() => {
    if (!unit) return null;
    const next = { windDeg, blanket, movedWindow };
    const key = checkKey(unit.id, permits, next, attempt);
    if (settledCheckKey.current === key) return null;
    return async () => {
      const result = { ...(await checkPlan(unit, permits, next)), plan: next };
      settledCheckKey.current = key;
      return result;
    };
  }, [unit, permits, windDeg, blanket, movedWindow, attempt]);

  const scanJob = useMemo(() => {
    if (!unit) return null;
    const next = { windDeg: 0, blanket, movedWindow };
    const key = scanKey(unit.id, permits, next, attempt);
    if (settledScanKey.current === key) return null;
    return async () => {
      const result = await scanPlan(unit, permits, next);
      settledScanKey.current = key;
      return result;
    };
  }, [unit, permits, blanket, movedWindow, attempt]);

  const onCheck = useCallback((result: Check) => {
    setCheck(result);
    setFailed(false);
  }, []);
  const onFailure = useCallback(() => setFailed(true), []);
  useLatest(checkJob, onCheck, onFailure);
  useLatest(scanJob, setScan, onFailure);

  const reloadUnits = useCallback(async () => {
    const rows = await fetchPublicUnits();
    setUnits(rows);
    return rows;
  }, []);

  /** Re-reads the open unit after a write or a session change. Falls back to the first unit when it is gone. */
  const refresh = useCallback(async (patch: Partial<ShiftPlan> = {}) => {
    if (!unit) return;
    try {
      const rows = await reloadUnits();
      if (requestedUnit.current?.id !== unit.id) return;
      const current = rows.find((u) => u.id === unit.id);
      await (current ? openUnit(current, { ...plan, ...patch }) : openUnit(rows[0]));
    } catch {
      setFailed(true);
    }
  }, [unit, plan, openUnit, reloadUnits]);

  const change = useCallback((patch: Partial<ShiftPlan>) => setPlan((current) => ({ ...current, ...patch })), []);
  const retry = useCallback(() => {
    const requested = requestedUnit.current;
    if (requested && requested.id !== unit?.id) void openUnit(requested);
    else setAttempt((n) => n + 1);
  }, [unit, openUnit]);

  return {
    units,
    unit,
    permits,
    plan,
    change,
    hour,
    setHour,
    openUnit,
    reloadUnits,
    refresh,
    failed,
    retry,
    check: unit && check?.unitId === unit.id ? check : null,
    sectors: unit && scan?.unitId === unit.id ? scan.sectors : [],
  };
}
