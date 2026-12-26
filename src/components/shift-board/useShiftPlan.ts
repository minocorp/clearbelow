import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  checkPlan,
  fetchPublicUnits,
  fetchUnitPermits,
  overlapHours,
  scanPlan,
  type ShiftPlan,
} from "@/lib/plan";
import type { PermitRow, PlantUnit } from "@/lib/types";

const RETRY_MS = 3000;
const NOON = 12;

type Check = Awaited<ReturnType<typeof checkPlan>> & { plan: ShiftPlan };
type Scan = Awaited<ReturnType<typeof scanPlan>>;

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

export function useShiftPlan() {
  const [units, setUnits] = useState<PlantUnit[]>([]);
  const [unit, setUnit] = useState<PlantUnit | null>(null);
  const [permits, setPermits] = useState<PermitRow[]>([]);
  const [plan, setPlan] = useState<ShiftPlan>({ windDeg: 0, blanket: false, movedWindow: null });
  const [hour, setHour] = useState(NOON);
  const [check, setCheck] = useState<Check | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const requestedUnit = useRef<PlantUnit | null>(null);

  /** Opens a unit at its forecast wind, or keeps `kept` when the same unit is being re-read. */
  const openUnit = useCallback(async (next: PlantUnit, kept?: ShiftPlan) => {
    requestedUnit.current = next;
    try {
      const rows = await fetchUnitPermits(next.id);
      const opening = kept ?? { windDeg: next.forecast_wind_deg, blanket: false, movedWindow: null };
      const first = await checkPlan(next, rows, opening);
      if (requestedUnit.current !== next) return;
      setUnit(next);
      setPermits(rows);
      setPlan(opening);
      setCheck({ ...first, plan: opening });
      if (!kept) {
        const overlap = first.clashes.length > 0 ? overlapHours(first.clashes[0]) : null;
        setHour(overlap ? (overlap.startHour + overlap.endHour) / 2 : NOON);
      }
      setFailed(false);
    } catch {
      if (requestedUnit.current === next) setFailed(true);
    }
  }, []);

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
    return async () => ({ ...(await checkPlan(unit, permits, next)), plan: next });
  }, [unit, permits, windDeg, blanket, movedWindow, attempt]);
  const scanJob = useMemo(
    () => (unit ? () => scanPlan(unit, permits, { windDeg: 0, blanket, movedWindow }) : null),
    [unit, permits, blanket, movedWindow, attempt]
  );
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
