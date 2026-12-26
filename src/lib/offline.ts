import { buildHazardBoxes, parseWorkWindowHours, SHIFT_DATE } from "./geometry";
import type { AuditEventRow, ClashResult, HazardType, PermitRow, PermitTokenRow, PlantUnit, SafeSlot, WindRoseSector } from "./types";

/**
 * Stand-in for amplify.ts when no backend is configured, so a static preview still renders.
 * Same function signatures, browser geometry instead of PostgreSQL.
 */

function unit(n: number, slug: string, name: string, subtitle: string, citation: string, wind: number, forecast: number, speed: number): PlantUnit {
  return {
    id: `11111111-1111-4111-8111-11111111110${n}`,
    slug,
    template_slug: slug,
    name,
    subtitle,
    csb_citation: citation,
    width_m: 40,
    depth_m: 40,
    deck_heights_m: [0, 4.7, 9.4, 14.1],
    wind_deg: wind,
    forecast_wind_deg: forecast,
    wind_speed_kt: speed,
    chain_head: "",
    is_public: true,
    owner_id: null,
  };
}

const UNITS: PlantUnit[] = [
  unit(1, "alkylation-hot-work", "Alkylation Unit 4", "Overhead arc welding above Deck 1 light hydrocarbon flange break", "Modeled on U.S. CSB SIMOPS hot-work & line-break investigations", 135, 315, 12),
  unit(2, "polysilicon-hcl-flange", "Polysilicon Access Structure", "Multi-crew turnaround platform with anhydrous HCl flange release & egress hazard", "U.S. CSB Wacker Polysilicon Investigation (Charleston, TN, Nov 2020)", 65, 245, 15),
  unit(3, "paper-mill-confined-resin", "Downflow Bleaching Tower", "Duct hot-work above confined-space flammable resin vessel relining", "U.S. CSB Evergreen Packaging Paper Mill Investigation (Canton, NC, Sep 2020)", 315, 135, 9),
];

type PermitSeed = [
  code: string, title: string, contractor: string, hazard: HazardType, deck: number,
  x: number, y: number, radius: number, zBottom: number, zTop: number,
  plume: [length: number, w0: number, w1: number] | null, start: string, end: string,
];

const PERMITS: PermitSeed[][] = [
  [
    ["PTW-2041", "Overhead Pipe Rack Arc Welding", "Apex Mechanical", "IGNITION", 3, 22, 18, 3, 0, 14.1, null, "13:00", "16:00"],
    ["PTW-2042", "Light HC / Acid Flange Opening", "Vanguard Piping", "FLAMMABLE_OPEN", 1, 14, 26, 2, 0, 5.5, [16, 1.2, 4.2], "12:30", "15:30"],
    ["PTW-2043", "Exchanger Bundle Crane Lift", "Titan Rigging", "CRANE_LIFT", 2, 33, 10, 4.2, 0, 14.1, null, "08:00", "11:30"],
    ["PTW-2044", "Cold Relief Valve Inspection", "Plant Operations", "COLD_WORK", 0, 9, 30, 2.5, 0, 4.7, null, "09:00", "17:00"],
    ["PTW-2045", "East Column Scaffold Erection", "Kestrel Access", "SCAFFOLD", 2, 32, 28, 2.8, 4.7, 14.1, null, "07:00", "12:00"],
    ["PTW-2046", "Relief Line Gamma Radiography", "NDT Global", "RADIOGRAPHY", 0, 27, 31, 4.5, 0, 4.7, null, "16:00", "18:00"],
  ],
  [
    ["PTW-5011", "Graphite Exchanger Hot Torquing", "Delta Millwrights", "IGNITION", 3, 25, 22, 3, 0, 14.1, null, "11:00", "15:00"],
    ["PTW-5012", "Anhydrous HCl Discharge Flange", "Chemline Crew B", "FLAMMABLE_OPEN", 1, 12, 16, 2.2, 0, 5.5, [17, 1.4, 4.4], "10:30", "14:30"],
    ["PTW-5013", "Upper Platform Rigging Hoist", "Ridgeway Rigging", "CRANE_LIFT", 2, 19, 20, 3.5, 0, 14.1, null, "15:00", "17:30"],
    ["PTW-5014", "Neutralizer Wash Standby", "Plant HSE", "COLD_WORK", 0, 9, 12, 2.5, 0, 4.7, null, "07:00", "17:00"],
  ],
  [
    ["PTW-8801", "Upper Ductwork Hot-Work & Grinding", "FiberTech Welding", "IGNITION", 3, 16, 24, 3, 0, 14.1, null, "13:00", "16:30"],
    ["PTW-8802", "Vessel Relining, Flammable Resin", "Coatings Corp", "FLAMMABLE_OPEN", 1, 24, 16, 2.2, 0, 5.5, [15, 1.2, 4], "12:00", "16:00"],
    ["PTW-8803", "Exhaust Blower Mechanical Check", "Mill Maintenance", "COLD_WORK", 2, 10, 12, 2.5, 4.7, 9.4, null, "08:00", "11:30"],
    ["PTW-8804", "Lower Manway Confined Space Entry", "Vessel Rescue Team", "CONFINED_SPACE", 0, 24, 16, 2.8, 0, 4.7, null, "08:00", "11:30"],
  ],
];

const RULES: Array<Pick<ClashResult, "rule_id" | "severity" | "description"> & { pair: [HazardType, HazardType] }> = [
  { rule_id: "IGNITION_X_FLAMMABLE", severity: "CRITICAL", pair: ["IGNITION", "FLAMMABLE_OPEN"], description: "Vertical hot-work spark drop intersects downwind flammable vapor plume" },
  { rule_id: "CRANE_X_CRANE", severity: "CRITICAL", pair: ["CRANE_LIFT", "CRANE_LIFT"], description: "Overlapping crane boom swing and suspended load drop envelopes" },
  { rule_id: "CRANE_X_FLAMMABLE", severity: "HIGH", pair: ["CRANE_LIFT", "FLAMMABLE_OPEN"], description: "Suspended heavy load drop over pressurized flange line-break" },
  { rule_id: "RADIOGRAPHY_X_RADIO", severity: "HIGH", pair: ["RADIOGRAPHY", "RADIOGRAPHY"], description: "Overlapping industrial gamma radiography exclusion perimeters" },
  { rule_id: "CONFINED_X_IGNITION", severity: "CRITICAL", pair: ["CONFINED_SPACE", "IGNITION"], description: "Unshielded hot-work above confined space vessel entry or vent" },
];

interface Overrides {
  unitId: string;
  fireBlanketPermitId?: string | null;
  fireBlanketZ?: number | null;
  overridePermitId?: string | null;
  overrideWindow?: string | null;
}

function permitsOf(unitId: string): PermitRow[] {
  const index = UNITS.findIndex((u) => u.id === unitId);
  return (PERMITS[index] ?? []).map(([code, title, contractor, hazard, deck, x, y, radius, zBottom, zTop, plume, start, end]) => ({
    id: code,
    unit_id: unitId,
    ptw_code: code,
    title,
    contractor,
    hazard_type: hazard,
    deck_index: deck,
    x_m: x,
    y_m: y,
    radius_m: radius,
    z_bottom_m: zBottom,
    z_top_m: zTop,
    fire_blanket_z_m: null,
    plume_length_m: plume?.[0] ?? 0,
    plume_half_w0_m: plume?.[1] ?? 1.2,
    plume_half_w1_m: plume?.[2] ?? 1.2,
    work_window: `[${SHIFT_DATE} ${start}+00,${SHIFT_DATE} ${end}+00)`,
    status: "ACTIVE",
  }));
}

function boxesOf(p: PermitRow, windDeg: number) {
  return buildHazardBoxes(p.x_m, p.y_m, p.radius_m, p.plume_length_m, p.plume_half_w0_m, p.plume_half_w1_m, windDeg);
}

function footprintsTouch(a: PermitRow, b: PermitRow, windDeg: number): boolean {
  const other = boxesOf(b, windDeg);
  return boxesOf(a, windDeg).some((m) =>
    other.some((n) => m.minX <= n.maxX && n.minX <= m.maxX && m.minY <= n.maxY && n.minY <= m.maxY)
  );
}

function ruleFor(a: PermitRow, b: PermitRow) {
  return RULES.find(
    ({ pair: [h, k] }) =>
      (h === a.hazard_type && k === b.hazard_type) || (h === b.hazard_type && k === a.hazard_type)
  );
}

const toIso = (hour: number) => new Date(Date.parse(`${SHIFT_DATE}T00:00:00Z`) + hour * 3_600_000).toISOString();

function clashesAt(params: Overrides, windDeg: number): ClashResult[] {
  const permits = permitsOf(params.unitId).map((p) => ({
    ...p,
    z_bottom_m: p.id === params.fireBlanketPermitId ? (params.fireBlanketZ ?? p.z_bottom_m) : p.z_bottom_m,
    work_window: p.id === params.overridePermitId ? (params.overrideWindow ?? p.work_window) : p.work_window,
  }));
  return permits.flatMap((a, i) =>
    permits.slice(i + 1).flatMap((b): ClashResult[] => {
      const rule = ruleFor(a, b);
      const zMin = Math.max(a.z_bottom_m, b.z_bottom_m);
      const zMax = Math.min(a.z_top_m, b.z_top_m);
      const [wa, wb] = [parseWorkWindowHours(a.work_window), parseWorkWindowHours(b.work_window)];
      const start = Math.max(wa.startHour, wb.startHour);
      const end = Math.min(wa.endHour, wb.endHour);
      if (!rule || zMin >= zMax || start >= end || !footprintsTouch(a, b, windDeg)) return [];
      return [{
        rule_id: rule.rule_id,
        severity: rule.severity,
        csb_reference: "",
        description: rule.description,
        permit_a_id: a.id,
        permit_a_code: a.ptw_code,
        permit_b_id: b.id,
        permit_b_code: b.ptw_code,
        sat_core_hit: false,
        gist_buffer_hit: true,
        z_overlap_min: zMin,
        z_overlap_max: zMax,
        t_overlap_start: toIso(start),
        t_overlap_end: toIso(end),
      }];
    })
  );
}

export async function fetchPublicUnits(): Promise<PlantUnit[]> {
  return UNITS;
}

export async function fetchUnitPermits(unitId: string): Promise<PermitRow[]> {
  return permitsOf(unitId);
}

export async function fetchAuditEvents(): Promise<AuditEventRow[]> {
  return [];
}

export async function fetchPermitTokens(): Promise<PermitTokenRow[]> {
  return [];
}

export async function simulateClashes(params: Overrides & { windDeg: number }) {
  const t0 = performance.now();
  const clashes = clashesAt(params, params.windDeg);
  return { clashes, latencyMs: Math.round((performance.now() - t0) * 10) / 10 };
}

export async function scanWindRose(params: Overrides): Promise<WindRoseSector[]> {
  return Array.from({ length: 16 }, (_, i) => ({
    sector_deg: i * 22.5,
    clash_count: clashesAt(params, i * 22.5).length,
    sat_core_clashes: 0,
  }));
}

export async function findSafeSlots(params: {
  unitId: string;
  permitId: string;
  windDeg: number;
  overrideZBottom?: number | null;
}): Promise<SafeSlot[]> {
  const permits = permitsOf(params.unitId);
  const target = permits.find((p) => p.id === params.permitId);
  if (!target) return [];
  const zBottom = params.overrideZBottom ?? target.z_bottom_m;
  const own = parseWorkWindowHours(target.work_window);
  const duration = own.endHour - own.startHour;
  const busy = permits
    .filter((o) => o.id !== target.id && ruleFor(target, o))
    .filter((o) => Math.max(o.z_bottom_m, zBottom) < Math.min(o.z_top_m, target.z_top_m))
    .filter((o) => footprintsTouch(target, o, params.windDeg))
    .map((o) => parseWorkWindowHours(o.work_window))
    .sort((a, b) => a.startHour - b.startHour);

  const slots: SafeSlot[] = [];
  let cursor = 6;
  for (const { startHour, endHour } of [...busy, { startHour: 19, endHour: 19 }]) {
    if (startHour - cursor >= duration) {
      slots.push({ slot_start: toIso(cursor), slot_end: toIso(startHour), duration_minutes: (startHour - cursor) * 60 });
    }
    cursor = Math.max(cursor, endHour);
  }
  return slots;
}
