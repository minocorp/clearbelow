import type { HazardType, PermitVisual } from "./types";

export const HAZARD_COLOR: Record<HazardType, string> = {
  IGNITION: "#f59e0b",
  FLAMMABLE_OPEN: "#06b6d4",
  CRANE_LIFT: "#818cf8",
  RADIOGRAPHY: "#e8edf5",
  CONFINED_SPACE: "#e8edf5",
  COLD_WORK: "#94a3b8",
  SCAFFOLD: "#94a3b8",
};

export const HAZARD_LABEL: Record<HazardType, string> = {
  IGNITION: "Hot work",
  FLAMMABLE_OPEN: "Flammable release",
  CRANE_LIFT: "Crane lift",
  RADIOGRAPHY: "Radiography",
  CONFINED_SPACE: "Confined space",
  COLD_WORK: "Cold work",
  SCAFFOLD: "Scaffold",
};

export const RULE_LABEL: Record<string, string> = {
  IGNITION_X_FLAMMABLE: "Hot work over flammable release",
  CRANE_X_CRANE: "Crane over crane",
  CRANE_X_FLAMMABLE: "Crane over flammable release",
  RADIOGRAPHY_X_RADIO: "Overlapping radiography",
  CONFINED_X_IGNITION: "Hot work over confined space",
};

export const STATUS_LABEL: Record<PermitVisual["status"], string> = {
  CLASH: "Clash",
  AUTO_SUSPENDED: "Stop work",
  SHIELDED: "Shielded",
  ACTIVE: "Active",
};

/** Hazards that hold exclusion tokens in Postgres. Cold work and scaffolds match no rule. */
export function hasExclusionBuffer(hazard: HazardType): boolean {
  return hazard !== "COLD_WORK" && hazard !== "SCAFFOLD";
}
