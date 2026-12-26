import * as amplify from "./amplify";
import { buildHazardBoxes, computeImpactPoint, parseWorkWindowHours } from "./geometry";
import * as offline from "./offline";
import type { ClashResult, ClashVisual, HazardType, PermitRow, PermitVisual, PlantUnit, SafeSlot } from "./types";

const source = amplify.backendConfigured ? amplify : offline;

export const { fetchPublicUnits, fetchUnitPermits, fetchAuditEvents, fetchPermitTokens } = source;

/** What the supervisor has changed on the board: wind, blanket and a moved hot-work window. */
export interface ShiftPlan {
  windDeg: number;
  blanket: boolean;
  movedWindow: string | null;
}

export const BLANKET_DECK = 2;

/** The hot work that mitigations act on. A permit on stop work counts only when no other hot work is active. */
export function hotWorkPermit(permits: PermitRow[]): PermitRow | null {
  const hotWork = permits.filter((p) => p.hazard_type === "IGNITION");
  return hotWork.find((p) => p.status === "ACTIVE") ?? hotWork[0] ?? null;
}

/** A blanket only shields hot work done above the deck it hangs on. */
export function canHoldBlanket(unit: PlantUnit, hazard: HazardType, zTop: number): boolean {
  return hazard === "IGNITION" && zTop > unit.deck_heights_m[BLANKET_DECK];
}

function overrides(unit: PlantUnit, permits: PermitRow[], plan: ShiftPlan) {
  const hotWork = hotWorkPermit(permits);
  return {
    unitId: unit.id,
    fireBlanketPermitId: plan.blanket ? hotWork?.id : null,
    fireBlanketZ: plan.blanket ? unit.deck_heights_m[BLANKET_DECK] : null,
    overridePermitId: plan.movedWindow ? hotWork?.id : null,
    overrideWindow: plan.movedWindow,
  };
}

export async function checkPlan(unit: PlantUnit, permits: PermitRow[], plan: ShiftPlan) {
  const hotWork = hotWorkPermit(permits);
  const [{ clashes, latencyMs }, slots] = await Promise.all([
    source.simulateClashes({ ...overrides(unit, permits, plan), windDeg: plan.windDeg }),
    hotWork
      ? source.findSafeSlots({
          unitId: unit.id,
          permitId: hotWork.id,
          windDeg: plan.windDeg,
          overrideZBottom: plan.blanket ? unit.deck_heights_m[BLANKET_DECK] : null,
        })
      : Promise.resolve([]),
  ]);
  return { unitId: unit.id, clashes, latencyMs, slots };
}

export async function scanPlan(unit: PlantUnit, permits: PermitRow[], plan: ShiftPlan) {
  return { unitId: unit.id, sectors: await source.scanWindRose(overrides(unit, permits, plan)) };
}

/** Keeps the permit's duration and starts it at `start`, as a tstzrange literal. */
export function windowStartingAt(permit: PermitRow, start: string): string {
  const { startHour, endHour } = parseWorkWindowHours(permit.work_window);
  const from = new Date(start);
  const to = new Date(from.getTime() + (endHour - startHour) * 3_600_000);
  return `[${from.toISOString()},${to.toISOString()})`;
}

export function earliestWindow(permit: PermitRow, slots: SafeSlot[]): string | null {
  return slots.length > 0 ? windowStartingAt(permit, slots[0].slot_start) : null;
}

export function overlapHours(clash: ClashResult) {
  return parseWorkWindowHours(`[${clash.t_overlap_start},${clash.t_overlap_end})`);
}

export function slotHours(slot: SafeSlot) {
  return parseWorkWindowHours(`[${slot.slot_start},${slot.slot_end})`);
}

export function toPermitVisuals(
  unit: PlantUnit,
  permits: PermitRow[],
  plan: ShiftPlan,
  clashes: ClashResult[]
): PermitVisual[] {
  const hotWork = hotWorkPermit(permits);
  const clashing = new Set(clashes.flatMap((c) => [c.permit_a_id, c.permit_b_id]));
  return permits.map((p) => {
    const shielded =
      p.status !== "AUTO_SUSPENDED" &&
      ((plan.blanket && p.id === hotWork?.id) || p.fire_blanket_z_m !== null);
    const moved = p.id === hotWork?.id ? plan.movedWindow : null;
    return {
      id: p.id,
      ptwCode: p.ptw_code,
      title: p.title,
      contractor: p.contractor,
      hazardType: p.hazard_type,
      deckIndex: p.deck_index,
      x: p.x_m,
      y: p.y_m,
      radius: p.radius_m,
      zBottom: p.z_bottom_m,
      zTop: p.z_top_m,
      fireBlanketZ: shielded ? unit.deck_heights_m[BLANKET_DECK] : p.fire_blanket_z_m,
      savedBlanketZ: p.fire_blanket_z_m,
      plumeLength: p.plume_length_m,
      plumeW0: p.plume_half_w0_m,
      plumeW1: p.plume_half_w1_m,
      ...parseWorkWindowHours(moved ?? p.work_window),
      status:
        p.status === "AUTO_SUSPENDED" ? "AUTO_SUSPENDED" : clashing.has(p.id) ? "CLASH" : shielded ? "SHIELDED" : "ACTIVE",
      gistBoxes: buildHazardBoxes(
        p.x_m, p.y_m, p.radius_m, p.plume_length_m, p.plume_half_w0_m, p.plume_half_w1_m, plan.windDeg
      ),
    };
  });
}

export function toClashVisuals(permits: PermitRow[], clashes: ClashResult[]): ClashVisual[] {
  const byId = new Map(permits.map((p) => [p.id, p]));
  return clashes.flatMap((c) => {
    const pair = [byId.get(c.permit_a_id), byId.get(c.permit_b_id)]
      .filter((p) => p !== undefined)
      .sort((a, b) => a.ptw_code.localeCompare(b.ptw_code));
    if (pair.length !== 2) return [];
    const [a, b] = pair;
    return [{
      ruleId: c.rule_id,
      severity: c.severity,
      permitAId: a.id,
      permitACode: a.ptw_code,
      permitBId: b.id,
      permitBCode: b.ptw_code,
      satCoreHit: c.sat_core_hit,
      gistBufferHit: c.gist_buffer_hit,
      zOverlapMin: c.z_overlap_min,
      zOverlapMax: c.z_overlap_max,
      impactPoint: computeImpactPoint(a, b, c.z_overlap_min, c.z_overlap_max),
    }];
  });
}
