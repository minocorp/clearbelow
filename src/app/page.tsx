import { createClient } from "@aws-amplifygen3/backend-client-js";
import { ShiftBoard } from "@/components/shift-board/ShiftBoard";
import type { InitialBoardData } from "@/components/shift-board/useShiftPlan";
import { hotWorkPermit } from "@/lib/plan";
import type { ClashResult, PermitRow, PlantUnit, SafeSlot, WindRoseSector } from "@/lib/types";

export const dynamic = "force-dynamic";

async function loadInitialBoard(): Promise<InitialBoardData | undefined> {
  const url = process.env.AMPLIFY_BACKEND_URL;
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !key) return undefined;

  try {
    const client = createClient(url, key);
    const { data: unitRows, error: unitErr } = await client
      .from("units")
      .select("*")
      .eq("is_public", true)
      .eq("is_ephemeral", false)
      .order("created_at", { ascending: true });
    if (unitErr || !unitRows || unitRows.length === 0) return undefined;

    const units = unitRows as PlantUnit[];
    const first = units[0];
    const { data: permitRows, error: permitErr } = await client
      .from("permits")
      .select("*")
      .eq("unit_id", first.id)
      .order("ptw_code", { ascending: true });
    if (permitErr || !permitRows) return undefined;

    const permits = permitRows as PermitRow[];
    const hotWork = hotWorkPermit(permits);
    const t0 = performance.now();

    const [clashRes, slotRes, roseRes] = await Promise.all([
      client.rpc("simulate_unit_clashes", {
        p_unit_id: first.id,
        p_wind_deg: first.forecast_wind_deg,
        p_fire_blanket_permit_id: null,
        p_fire_blanket_z_m: null,
        p_override_permit_id: null,
        p_override_window: null,
      }),
      hotWork
        ? client.rpc("find_safe_slots", {
            p_unit_id: first.id,
            p_permit_id: hotWork.id,
            p_wind_deg: first.forecast_wind_deg,
            p_shift_start: "2027-01-10T06:00:00Z",
            p_shift_end: "2027-01-10T19:00:00Z",
            p_override_z_bottom: null,
          })
        : Promise.resolve({ data: [], error: null }),
      client.rpc("scan_wind_rose", {
        p_unit_id: first.id,
        p_fire_blanket_permit_id: null,
        p_fire_blanket_z_m: null,
        p_override_permit_id: null,
        p_override_window: null,
      }),
    ]);

    const latencyMs = Math.round((performance.now() - t0) * 10) / 10;
    if (clashRes.error || roseRes.error) return undefined;

    const sectors: WindRoseSector[] = ((roseRes.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      sector_deg: Number(r.sector_deg),
      clash_count: Number(r.clash_count),
      sat_core_clashes: Number(r.sat_core_clashes),
    }));

    return {
      units,
      unit: first,
      permits,
      clashes: (clashRes.data ?? []) as ClashResult[],
      slots: (slotRes.data ?? []) as SafeSlot[],
      sectors,
      latencyMs,
    };
  } catch {
    return undefined;
  }
}

export default async function Page() {
  const initialData = await loadInitialBoard();
  return <ShiftBoard initialData={initialData} />;
}
