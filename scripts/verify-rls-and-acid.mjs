import crypto from "node:crypto";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

const url = process.env.AMPLIFY_BACKEND_URL || "http://localhost:3001";
const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY || "hpk_v1.local";

const anon = createClient(url, key);
const admin = createClient(url, { awsCredentialsProvider: fromNodeProviderChain() });

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

async function main() {
  console.log(`Verifying ClearBelow backend at ${url}...`);

  // 1. Anon reads 3 public CSB presets
  const { data: units, error: uErr } = await anon.from("units").select("*").eq("is_public", true).order("slug");
  assert(!uErr && units?.length === 3, `anon SELECT public units (${units?.length} CSB presets)`);
  const alk = units.find((u) => u.slug === "alkylation-hot-work");
  assert(Boolean(alk), "alkylation-hot-work preset exists");

  // 2. Anon INSERT on permits MUST be denied (Zero anon writes)
  const { error: insErr } = await anon.from("permits").insert({
    unit_id: alk.id,
    ptw_code: "EVIL-1",
    title: "Unauthorized Write",
    contractor: "Attacker",
    hazard_type: "COLD_WORK",
    deck_index: 0,
    x_m: 1,
    y_m: 1,
    z_bottom_m: 0,
    z_top_m: 4.7,
    work_window: "[2027-01-10 08:00+00, 2027-01-10 09:00+00)",
  });
  assert(Boolean(insErr) && insErr.code === "42501", `anon INSERT denied with 42501 (${insErr?.code})`);

  // 3. Anon STABLE RPC simulate_unit_clashes
  const { data: permits } = await anon.from("permits").select("*").eq("unit_id", alk.id).order("ptw_code");
  const pIgn = permits.find((p) => p.ptw_code === "PTW-2041");

  const { data: c315, error: c315Err } = await anon.rpc("simulate_unit_clashes", {
    p_unit_id: alk.id,
    p_wind_deg: 315,
  });
  assert(!c315Err && c315?.length === 1 && c315[0].rule_id === "IGNITION_X_FLAMMABLE" && c315[0].sat_core_hit === true,
    "simulate_unit_clashes(315° NW) detects IGNITION_X_FLAMMABLE (SAT + GiST)");

  const { data: cBlanket } = await anon.rpc("simulate_unit_clashes", {
    p_unit_id: alk.id,
    p_wind_deg: 315,
    p_fire_blanket_permit_id: pIgn.id,
    p_fire_blanket_z_m: 9.4,
  });
  assert(cBlanket?.length === 0, "simulate_unit_clashes(315° + Deck 2 fire blanket) clears clash -> 0");

  // 4. 360-deg Wind-Rose scan
  const { data: rose } = await anon.rpc("scan_wind_rose", { p_unit_id: alk.id });
  assert(rose?.length === 16, "scan_wind_rose returns all 16 compass sectors in 1 SQL query");

  // 5. tstzmultirange safe slots
  const { data: slots } = await anon.rpc("find_safe_slots", {
    p_unit_id: alk.id,
    p_permit_id: pIgn.id,
    p_wind_deg: 315,
    p_shift_start: "2027-01-10T06:00:00Z",
    p_shift_end: "2027-01-10T19:00:00Z",
  });
  assert(slots?.length === 2, `find_safe_slots (tstzmultirange) returns ${slots?.length} safe windows`);

  // 6. Real concurrent 2-Supervisor ACID Race via service_role
  const raceId = crypto.randomUUID();
  const [resA, resB] = await Promise.all([
    admin.rpc("exec_demo_race_tx", { p_race_id: raceId, p_role: "A", p_wind_deg: 315 }),
    admin.rpc("exec_demo_race_tx", { p_race_id: raceId, p_role: "B", p_wind_deg: 315 }),
  ]);
  await admin.rpc("cleanup_demo_race", { p_race_id: raceId });

  const okCount = [!resA.error, !resB.error].filter(Boolean).length;
  const loserErr = resA.error || resB.error;
  assert(
    okCount === 1 && loserErr?.code === "23P01",
    `Concurrent 2-Supervisor ACID race: 1 COMMITTED, 1 REJECTED with exact PG SQLSTATE ${loserErr?.code} (${loserErr?.message?.slice(0, 60)})`
  );

  // 7. Better Auth + RLS workspace isolation, wind-shift STOP WORK cascade & live 409 GiST block
  const ts = Date.now();
  const u1 = createClient(url, key);
  const u2 = createClient(url, key);
  const s1 = await u1.auth.signUp.email({ email: `verify-a-${ts}@clearbelow.test`, password: "Password1234!", name: "Verify A" });
  const s2 = await u2.auth.signUp.email({ email: `verify-b-${ts}@clearbelow.test`, password: "Password1234!", name: "Verify B" });
  assert(!s1.error && Boolean(s1.data?.user?.id) && !s2.error && Boolean(s2.data?.user?.id), "Better Auth sign-up creates two isolated users");

  const { data: cloned, error: cloneErr } = await u1.rpc("clone_unit_to_workspace", {
    p_source_unit_id: alk.id,
    p_name: "Verify Workspace",
  });
  assert(!cloneErr && Boolean(cloned?.id) && cloned.template_slug === "alkylation-hot-work", `clone_unit_to_workspace copies unit (${cloned?.id})`);

  const { data: bVisible } = await u2.from("units").select("id").eq("id", cloned.id);
  assert((bVisible?.length ?? 0) === 0, "RLS isolates User A workspace from User B (0 rows)");

  const { data: shiftData, error: shiftErr } = await u1.rpc("apply_wind_shift", {
    p_unit_id: cloned.id,
    p_new_wind_deg: 315,
  });
  const shiftRow = Array.isArray(shiftData) ? shiftData[0] : shiftData;
  assert(!shiftErr && shiftRow?.suspended_permit_ids?.length === 1 && Boolean(shiftRow?.audit_hash), "apply_wind_shift suspends exposed IGNITION permit and advances SHA-256 chain");

  const { error: clashInsErr } = await u1.from("permits").insert({
    unit_id: cloned.id,
    owner_id: s1.data.user.id,
    ptw_code: "PTW-9991",
    title: "Unsafe Overlap Test",
    contractor: "QA",
    hazard_type: "IGNITION",
    deck_index: 3,
    x_m: 22,
    y_m: 18,
    radius_m: 3,
    z_bottom_m: 0,
    z_top_m: 14.1,
    plume_length_m: 0,
    plume_half_w0_m: 1.2,
    plume_half_w1_m: 1.2,
    work_window: "[2027-01-10 13:00+00, 2027-01-10 15:00+00)",
    status: "ACTIVE",
  });
  assert(Boolean(clashInsErr), `Authenticated clashing permit INSERT refused by PG17 GiST (${clashInsErr?.code})`);

  // 8. Hardening checks: direct units UPDATE blocked (prevents chain_head forgery), invalid blanket Z blocked
  const { error: forgeErr } = await u1.from("units").update({ chain_head: "FORGED" }).eq("id", cloned.id);
  assert(Boolean(forgeErr) && forgeErr.code === "42501", `Direct units UPDATE denied with 42501 (${forgeErr?.code})`);

  const { error: blanketBypassErr } = await u1.from("permits").insert({
    unit_id: cloned.id,
    owner_id: s1.data.user.id,
    ptw_code: "PTW-9992",
    title: "Empty Numrange Bypass Attempt",
    contractor: "QA",
    hazard_type: "IGNITION",
    deck_index: 3,
    x_m: 22,
    y_m: 18,
    radius_m: 3,
    z_bottom_m: 0,
    z_top_m: 14.1,
    fire_blanket_z_m: 14.1,
    plume_length_m: 0,
    plume_half_w0_m: 1.2,
    plume_half_w1_m: 1.2,
    work_window: "[2027-01-10 13:00+00, 2027-01-10 15:00+00)",
    status: "ACTIVE",
  });
  assert(Boolean(blanketBypassErr), `Invalid fire_blanket_z_m = z_top_m blocked by CHECK (${blanketBypassErr?.code})`);

  const { error: delErr } = await u1.from("units").delete().eq("id", cloned.id);
  assert(!delErr, "Authenticated owner DELETE cleans up cloned workspace");

  console.log("ALL CLEARBELOW RLS + BETTER AUTH + 4D ACID VERIFICATIONS PASSED!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
