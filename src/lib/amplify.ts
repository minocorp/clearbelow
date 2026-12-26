import { createClient } from "@aws-amplifygen3/backend-client-js";
import type {
  AuditEventRow,
  AuthUser,
  ClashResult,
  CsvAuditFinding,
  CsvPermitInput,
  NewPermitInput,
  PermitRow,
  PermitTokenRow,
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

export async function getAuthUser(): Promise<AuthUser | null> {
  if (!backendConfigured) return null;
  const client = getBrowserBackend();
  const { data } = await client.auth.getSession();
  const user = data?.session?.user;
  if (!user) return null;
  return {
    id: user.id,
    email: typeof user.email === "string" ? user.email : undefined,
    name: typeof user.name === "string" ? user.name : undefined,
  };
}

export async function signInWithEmail(email: string, password: string): Promise<{ user: AuthUser | null; error: string | null }> {
  const client = getBrowserBackend();
  const { data, error } = await client.auth.signIn.email({ email: email.trim(), password });
  if (error) {
    return { user: null, error: error.message || "Sign-in failed." };
  }
  const user = data?.user;
  return {
    user: user ? { id: user.id, email: user.email, name: user.name } : await getAuthUser(),
    error: null,
  };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  name: string
): Promise<{ user: AuthUser | null; error: string | null }> {
  const client = getBrowserBackend();
  const { data, error } = await client.auth.signUp.email({
    email: email.trim(),
    password,
    name: name.trim() || email.trim().split("@")[0],
  });
  if (error) {
    return { user: null, error: error.message || "Sign-up failed." };
  }
  const user = data?.user;
  return {
    user: user ? { id: user.id, email: user.email, name: user.name } : await getAuthUser(),
    error: null,
  };
}

export async function signOutUser(): Promise<void> {
  if (!backendConfigured) return;
  const client = getBrowserBackend();
  await client.auth.signOut();
}

export async function fetchPublicUnits(): Promise<PlantUnit[]> {
  const client = getBrowserBackend();
  const { data, error } = await client
    .from("units")
    .select("*")
    .eq("is_ephemeral", false)
    .order("is_public", { ascending: false })
    .order("created_at", { ascending: true });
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

export async function fetchAuditEvents(unitId: string): Promise<AuditEventRow[]> {
  const client = getBrowserBackend();
  const { data, error } = await client
    .from("audit_events")
    .select("*")
    .eq("unit_id", unitId)
    .order("id", { ascending: false })
    .limit(8);
  if (error) throw new Error(error.message);
  return (data ?? []) as AuditEventRow[];
}

export async function fetchPermitTokens(unitId: string, permitId: string): Promise<PermitTokenRow[]> {
  const client = getBrowserBackend();
  const { data, error } = await client
    .from("permit_conflict_tokens")
    .select("id,rule_id,is_symmetric,role_side,cell_index,xy_box,z_envelope,work_window")
    .eq("unit_id", unitId)
    .eq("permit_id", permitId)
    .order("rule_id", { ascending: true })
    .order("cell_index", { ascending: true })
    .limit(24);
  if (error) throw new Error(error.message);
  return (data ?? []) as PermitTokenRow[];
}

export async function cloneUnitToWorkspace(sourceUnitId: string, name?: string): Promise<PlantUnit> {
  const client = getBrowserBackend();
  const { data, error } = await client.rpc("clone_unit_to_workspace", {
    p_source_unit_id: sourceUnitId,
    p_name: name ?? null,
  });
  if (error) throw new Error(error.message);
  return data as PlantUnit;
}

export async function deleteWorkspaceUnit(unitId: string): Promise<void> {
  const client = getBrowserBackend();
  const { error } = await client.from("units").delete().eq("id", unitId);
  if (error) throw new Error(error.message);
}

export async function createWorkspacePermit(
  unitId: string,
  ownerId: string,
  input: NewPermitInput
): Promise<{ ok: true; permit: PermitRow } | { ok: false; isExclusion: boolean; code: string; message: string }> {
  const client = getBrowserBackend();
  const { data, error } = await client
    .from("permits")
    .insert({
      unit_id: unitId,
      owner_id: ownerId,
      ptw_code: input.ptw_code,
      title: input.title,
      contractor: input.contractor,
      hazard_type: input.hazard_type,
      deck_index: input.deck_index,
      x_m: input.x_m,
      y_m: input.y_m,
      radius_m: input.radius_m,
      z_bottom_m: input.z_bottom_m,
      z_top_m: input.z_top_m,
      fire_blanket_z_m: input.fire_blanket_z_m ?? null,
      plume_length_m: input.plume_length_m,
      plume_half_w0_m: input.plume_half_w0_m,
      plume_half_w1_m: input.plume_half_w1_m,
      work_window: input.work_window,
      status: "ACTIVE",
    })
    .select("*")
    .single();
  if (error) {
    const code = error.code ?? "WRITE_CONFLICT";
    const isExclusion = code === "23P01" || code === "WRITE_CONFLICT";
    return { ok: false, isExclusion, code, message: error.message };
  }
  await client.rpc("log_permit_action", {
    p_unit_id: unitId,
    p_event_type: "PERMIT_ISSUED",
    p_payload: { ptw_code: input.ptw_code, hazard_type: input.hazard_type, deck_index: input.deck_index },
  });
  return { ok: true, permit: data as PermitRow };
}

export async function updateWorkspacePermit(
  unitId: string,
  permitId: string,
  ptwCode: string,
  patch: Partial<Pick<PermitRow, "status" | "fire_blanket_z_m" | "work_window">>
): Promise<{ ok: true; permit: PermitRow } | { ok: false; isExclusion: boolean; code: string; message: string }> {
  const client = getBrowserBackend();
  const { data, error } = await client
    .from("permits")
    .update(patch)
    .eq("id", permitId)
    .select("*")
    .single();
  if (error) {
    const code = error.code ?? "WRITE_CONFLICT";
    const isExclusion = code === "23P01" || code === "WRITE_CONFLICT";
    return { ok: false, isExclusion, code, message: error.message };
  }
  await client.rpc("log_permit_action", {
    p_unit_id: unitId,
    p_event_type: "PERMIT_UPDATED",
    p_payload: { ptw_code: ptwCode, ...patch },
  });
  return { ok: true, permit: data as PermitRow };
}

export async function deleteWorkspacePermit(unitId: string, permitId: string, ptwCode: string): Promise<void> {
  const client = getBrowserBackend();
  const { error } = await client.from("permits").delete().eq("id", permitId);
  if (error) throw new Error(error.message);
  await client.rpc("log_permit_action", {
    p_unit_id: unitId,
    p_event_type: "PERMIT_REMOVED",
    p_payload: { ptw_code: ptwCode },
  });
}

export async function commitWindShift(
  unitId: string,
  newWindDeg: number
): Promise<{ suspendedPermitIds: string[]; auditHash: string }> {
  const client = getBrowserBackend();
  const { data, error } = await client.rpc("apply_wind_shift", {
    p_unit_id: unitId,
    p_new_wind_deg: newWindDeg,
  });
  if (error) throw new Error(error.message);
  const row = (Array.isArray(data) ? data[0] : data) as
    | { suspended_permit_ids?: string[]; audit_hash?: string }
    | undefined;
  return {
    suspendedPermitIds: row?.suspended_permit_ids ?? [],
    auditHash: row?.audit_hash ?? "",
  };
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
