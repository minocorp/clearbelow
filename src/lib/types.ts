export type HazardType =
  | "IGNITION"
  | "FLAMMABLE_OPEN"
  | "CRANE_LIFT"
  | "RADIOGRAPHY"
  | "CONFINED_SPACE"
  | "COLD_WORK"
  | "SCAFFOLD";

export type PermitStatus = "DRAFT" | "ACTIVE" | "AUTO_SUSPENDED" | "COMPLETED";

export interface AuthUser {
  id: string;
  email?: string;
  name?: string;
}

export interface AuditEventRow {
  id: number;
  unit_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  prev_hash: string;
  event_hash: string;
  actor_id: string | null;
  created_at: string;
}

export interface PermitTokenRow {
  id: number;
  rule_id: string;
  is_symmetric: boolean;
  role_side: "A" | "B" | "S";
  cell_index: number;
  xy_box: string;
  z_envelope: string;
  work_window: string;
}

export interface PlantUnit {
  id: string;
  slug: string | null;
  template_slug?: string | null;
  name: string;
  subtitle: string;
  csb_citation: string;
  width_m: number;
  depth_m: number;
  deck_heights_m: number[];
  wind_deg: number;
  forecast_wind_deg: number;
  wind_speed_kt: number;
  chain_head: string;
  is_public: boolean;
  owner_id?: string | null;
}

export interface NewPermitInput {
  ptw_code: string;
  title: string;
  contractor: string;
  hazard_type: HazardType;
  deck_index: number;
  x_m: number;
  y_m: number;
  radius_m: number;
  z_bottom_m: number;
  z_top_m: number;
  fire_blanket_z_m?: number | null;
  plume_length_m: number;
  plume_half_w0_m: number;
  plume_half_w1_m: number;
  work_window: string;
}

export interface PermitRow {
  id: string;
  unit_id: string;
  ptw_code: string;
  title: string;
  contractor: string;
  hazard_type: HazardType;
  deck_index: number;
  x_m: number;
  y_m: number;
  radius_m: number;
  z_bottom_m: number;
  z_top_m: number;
  fire_blanket_z_m: number | null;
  plume_length_m: number;
  plume_half_w0_m: number;
  plume_half_w1_m: number;
  work_window: string;
  status: PermitStatus;
}

export interface ClashResult {
  rule_id: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  csb_reference: string;
  description: string;
  permit_a_id: string;
  permit_a_code: string;
  permit_b_id: string;
  permit_b_code: string;
  sat_core_hit: boolean;
  gist_buffer_hit: boolean;
  z_overlap_min: number;
  z_overlap_max: number;
  t_overlap_start: string;
  t_overlap_end: string;
}

export interface WindRoseSector {
  sector_deg: number;
  clash_count: number;
  sat_core_clashes: number;
}

export interface SafeSlot {
  slot_start: string;
  slot_end: string;
  duration_minutes: number;
}

export interface HazardBox2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface PermitVisual {
  id: string;
  ptwCode: string;
  title: string;
  contractor: string;
  hazardType: HazardType;
  deckIndex: number;
  x: number;
  y: number;
  radius: number;
  zBottom: number;
  zTop: number;
  /** Blanket in the plan on screen. `savedBlanketZ` is the one stored on the permit. */
  fireBlanketZ: number | null;
  savedBlanketZ: number | null;
  plumeLength: number;
  plumeW0: number;
  plumeW1: number;
  startHour: number;
  endHour: number;
  status: "ACTIVE" | "AUTO_SUSPENDED" | "CLASH" | "SHIELDED";
  gistBoxes: HazardBox2D[];
}

export interface ClashVisual {
  ruleId: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  permitAId: string;
  permitACode: string;
  permitBId: string;
  permitBCode: string;
  satCoreHit: boolean;
  gistBufferHit: boolean;
  zOverlapMin: number;
  zOverlapMax: number;
  impactPoint: { x: number; y: number; z: number };
}

export interface PlantViewport3DProps {
  unit: { widthM: number; depthM: number; deckHeightsM: number[]; variant?: string | null };
  windDeg: number;
  windSpeedKt: number;
  currentHour: number;
  permits: PermitVisual[];
  clashes: ClashVisual[];
  selectedPermitId: string | null;
  onSelectPermit: (id: string) => void;
  showGistBuffer: boolean;
  onShowGistBuffer: (show: boolean) => void;
}

export interface RaceAttemptResult {
  role: "A" | "B";
  ptwCode: string;
  httpStatus: number;
  committed: boolean;
  durationMs: number;
  txid?: number;
  auditHash?: string;
  sqlstate?: string;
  constraint?: string;
  detail?: string;
}

export interface CsvPermitInput {
  ptw_code: string;
  title?: string;
  contractor?: string;
  hazard_type: HazardType;
  deck_index?: number;
  x_m: number;
  y_m: number;
  radius_m: number;
  z_bottom_m: number;
  z_top_m: number;
  plume_length_m: number;
  plume_half_w0_m: number;
  plume_half_w1_m: number;
  start_at: string;
  end_at: string;
}

export interface CsvAuditFinding {
  rule_id: string;
  severity: string;
  permit_a_code: string;
  permit_b_code: string;
  sat_core_hit: boolean;
  gist_buffer_hit: boolean;
  z_overlap_min: number;
  z_overlap_max: number;
}
