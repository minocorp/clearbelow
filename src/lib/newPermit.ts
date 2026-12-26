import { buildHazardBoxes, formatHour, parseWorkWindowHours, SHIFT_DATE } from "./geometry";
import { BLANKET_DECK, canHoldBlanket } from "./plan";
import type { HazardType, NewPermitInput, PermitRow, PlantUnit } from "./types";

export interface PermitDraft {
  ptwCode: string;
  title: string;
  contractor: string;
  hazard: HazardType;
  deck: number;
  x: string;
  y: string;
  radius: string;
  startHour: number;
  endHour: number;
  blanket: boolean;
}

export type DraftProblems = Partial<Record<keyof PermitDraft, string>>;

const MAX_RADIUS = 50;
const PLUME = { length: 16, startHalfWidth: 1.2, endHalfWidth: 4.2 };

function nextCode(permits: PermitRow[]): string {
  const numbers = permits.map((p) => Number(p.ptw_code.match(/\d+$/)?.[0] ?? 0));
  return `PTW-${Math.max(1000, ...numbers) + 1}`;
}

export function blankDraft(permits: PermitRow[]): PermitDraft {
  return {
    ptwCode: nextCode(permits),
    title: "",
    contractor: "",
    hazard: "IGNITION",
    deck: 3,
    x: "20",
    y: "20",
    radius: "3",
    startHour: 13,
    endHour: 15,
    blanket: false,
  };
}

/** Hot work in the middle of the active release at the committed wind, so the database has to refuse it. */
export function clashingHotWork(unit: PlantUnit, permits: PermitRow[]): PermitDraft | null {
  const release = permits.find((p) => p.hazard_type === "FLAMMABLE_OPEN" && p.status === "ACTIVE");
  if (!release) return null;
  const cells = buildHazardBoxes(
    release.x_m, release.y_m, release.radius_m,
    release.plume_length_m, release.plume_half_w0_m, release.plume_half_w1_m, unit.wind_deg
  );
  const cell = cells[Math.floor(cells.length / 2)];
  const { startHour, endHour } = parseWorkWindowHours(release.work_window);
  return {
    ...blankDraft(permits),
    title: "Bracket welding above open flange",
    contractor: "Apex Mechanical",
    x: ((cell.minX + cell.maxX) / 2).toFixed(1),
    y: ((cell.minY + cell.maxY) / 2).toFixed(1),
    startHour,
    endHour: Math.min(startHour + 2, endHour),
  };
}

export function safeColdWork(permits: PermitRow[]): PermitDraft {
  return {
    ...blankDraft(permits),
    title: "Pressure gauge calibration",
    contractor: "Plant Operations",
    hazard: "COLD_WORK",
    deck: 1,
    x: "30",
    y: "20",
    radius: "2",
    startHour: 9,
    endHour: 11,
  };
}

/** Elevation range the job can affect: sparks and dropped loads reach the ground, other work stays on its deck. */
export function draftEnvelope(unit: PlantUnit, { hazard, deck }: PermitDraft): [bottom: number, top: number] {
  const decks = unit.deck_heights_m;
  const storey = decks[1] - decks[0];
  switch (hazard) {
    case "IGNITION":
      return [0, decks[deck] || storey];
    case "CRANE_LIFT":
      return [0, decks[decks.length - 1]];
    case "FLAMMABLE_OPEN":
      return [0, decks[deck] + 0.8];
    default:
      return [decks[deck], decks[deck + 1] ?? decks[deck] + storey];
  }
}

export function draftHoldsBlanket(unit: PlantUnit, draft: PermitDraft): boolean {
  return canHoldBlanket(unit, draft.hazard, draftEnvelope(unit, draft)[1]);
}

function outside(value: string, min: number, max: number): boolean {
  return value.trim() === "" || !(Number(value) >= min && Number(value) <= max);
}

export function draftProblems(unit: PlantUnit, permits: PermitRow[], draft: PermitDraft): DraftProblems {
  const code = draft.ptwCode.trim();
  return {
    ...(!code && { ptwCode: "Enter a permit number." }),
    ...(permits.some((p) => p.ptw_code === code) && { ptwCode: "This number is already on the shift." }),
    ...(!draft.title.trim() && { title: "Describe the job." }),
    ...(!draft.contractor.trim() && { contractor: "Name the contractor." }),
    ...(outside(draft.x, 0, unit.width_m) && { x: `0 to ${unit.width_m} m` }),
    ...(outside(draft.y, 0, unit.depth_m) && { y: `0 to ${unit.depth_m} m` }),
    ...(outside(draft.radius, 0.5, MAX_RADIUS) && { radius: `0.5 to ${MAX_RADIUS} m` }),
    ...(draft.endHour <= draft.startHour && { endHour: "Must be after the start." }),
  };
}

export function toNewPermit(unit: PlantUnit, draft: PermitDraft): NewPermitInput {
  const [bottom, top] = draftEnvelope(unit, draft);
  const release = draft.hazard === "FLAMMABLE_OPEN";
  return {
    ptw_code: draft.ptwCode.trim(),
    title: draft.title.trim(),
    contractor: draft.contractor.trim(),
    hazard_type: draft.hazard,
    deck_index: draft.deck,
    x_m: Number(draft.x),
    y_m: Number(draft.y),
    radius_m: Number(draft.radius),
    z_bottom_m: bottom,
    z_top_m: top,
    fire_blanket_z_m: draft.blanket && draftHoldsBlanket(unit, draft) ? unit.deck_heights_m[BLANKET_DECK] : null,
    plume_length_m: release ? PLUME.length : 0,
    plume_half_w0_m: PLUME.startHalfWidth,
    plume_half_w1_m: release ? PLUME.endHalfWidth : PLUME.startHalfWidth,
    work_window: `[${SHIFT_DATE}T${formatHour(draft.startHour)}Z,${SHIFT_DATE}T${formatHour(draft.endHour)}Z)`,
  };
}
