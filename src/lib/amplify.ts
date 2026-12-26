import { createClient } from "@aws-amplifygen3/backend-client-js";
import type {
  ClashResult,
  CsvAuditFinding,
  CsvPermitInput,
  PermitRow,
  PlantUnit,
  SafeSlot,
  WindRoseSector,
} from "./types";

export const backendConfigured = Boolean(
  process.env.AMPLIFY_BACKEND_URL && process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
);

let browserClient: ReturnType<typeof createClient> | null = null;

export function getBrowserBackend() {
  const url = process.env.AMPLIFY_BACKEND_URL;
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("AMPLIFY_BACKEND_URL or AMPLIFY_BACKEND_PUBLISHABLE_KEY is not configured.");
  }
  if (!browserClient) {
    browserClient = createClient(url, key);
  }
  return browserClient;
}

export async function fetchPublicUnits(): Promise<PlantUnit[]> {
  const client = getBrowserBackend();
  const { data, error } = await client
    .from("units")
    .select("*")
    .eq("is_public", true)
    .order("id", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as PlantUnit[];
}

export async function fetchUnitPermits(unitId: string): Promise<PermitRow[]> {
  const client = getBrowserBackend();
  const { data, error } = await client
    .from("permits")
    .select("*")
    .eq("unit_id", unitId)
    .order("ptw_code", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as PermitRow[];
}

export async function simulateClashes(params: {
  unitId: string;
  windDeg: number;
  fireBlanketPermitId?: string | null;
  fireBlanketZ?: number | null;
  overridePermitId?: string | null;
  overrideWindow?: string | null;
}): Promise<{ clashes: ClashResult[]; latencyMs: number }> {
  const client = getBrowserBackend();
  const t0 = performance.now();
  const { data, error } = await client.rpc("simulate_unit_clashes", {
    p_unit_id: params.unitId,
    p_wind_deg: params.windDeg,
    p_fire_blanket_permit_id: params.fireBlanketPermitId ?? null,
    p_fire_blanket_z_m: params.fireBlanketZ ?? null,
    p_override_permit_id: params.overridePermitId ?? null,
    p_override_window: params.overrideWindow ?? null,
  });
  const latencyMs = Math.round((performance.now() - t0) * 10) / 10;
  if (error) throw new Error(error.message);
  return { clashes: (data ?? []) as ClashResult[], latencyMs };
}

export async function scanWindRose(params: {
  unitId: string;
  fireBlanketPermitId?: string | null;
  fireBlanketZ?: number | null;
  overridePermitId?: string | null;
  overrideWindow?: string | null;
}): Promise<WindRoseSector[]> {
  const client = getBrowserBackend();
  const { data, error } = await client.rpc("scan_wind_rose", {
    p_unit_id: params.unitId,
    p_fire_blanket_permit_id: params.fireBlanketPermitId ?? null,
    p_fire_blanket_z_m: params.fireBlanketZ ?? null,
    p_override_permit_id: params.overridePermitId ?? null,
    p_override_window: params.overrideWindow ?? null,
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    sector_deg: Number(r.sector_deg),
    clash_count: Number(r.clash_count),
    sat_core_clashes: Number(r.sat_core_clashes),
  }));
}

export async function findSafeSlots(params: {
  unitId: string;
  permitId: string;
  windDeg: number;
  shiftStart?: string;
  shiftEnd?: string;
  overrideZBottom?: number | null;
}): Promise<SafeSlot[]> {
  const client = getBrowserBackend();
  const { data, error } = await client.rpc("find_safe_slots", {
    p_unit_id: params.unitId,
    p_permit_id: params.permitId,
    p_wind_deg: params.windDeg,
    p_shift_start: params.shiftStart ?? "2027-01-10T06:00:00Z",
    p_shift_end: params.shiftEnd ?? "2027-01-10T19:00:00Z",
    p_override_z_bottom: params.overrideZBottom ?? null,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as SafeSlot[];
}

export async function auditCsvBatch(
  windDeg: number,
  permits: CsvPermitInput[]
): Promise<{ findings: CsvAuditFinding[]; latencyMs: number }> {
  const client = getBrowserBackend();
  const t0 = performance.now();
  const { data, error } = await client.rpc("audit_csv_batch", {
    p_wind_deg: windDeg,
    p_permits: permits,
  });
  const latencyMs = Math.round((performance.now() - t0) * 10) / 10;
  if (error) throw new Error(error.message);
  return { findings: (data ?? []) as CsvAuditFinding[], latencyMs };
}
