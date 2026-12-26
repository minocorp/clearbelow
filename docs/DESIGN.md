# ClearBelow — Architecture & Design Specification

- **Product Name**: **ClearBelow**
- **Live Production URL**: https://clearbelow.amplify.app (zero login required)
- **Tagline**: *"Paper permits never look down. ClearBelow locks every deck beneath your torch in PostgreSQL 17."*
- **Hackathon**: AWS Amplify Your Ideas Hackathon (2027) · Category `#workplace-efficiency`
- **Operating Cost**: **$0.00 / month** (AWS Amplify Gen 3 Basic · `us-east-1` · Zero Bedrock · Zero PostGIS)
- **Live DB Verification**: **16/16 PG17 + Better Auth + RLS assertions PASSED + `aws amplifygen3 db lint --schema public,private --level warning` 0 errors / 0 warnings** locally and in production.

---

## 1. Problem & Real-World Evidence

Mid-size chemical plants, paper mills, shipyards, and EPC turnaround contractors run 300–1,500-person maintenance shutdowns using paper Permit-to-Work (PTW) binders, Excel sheets, and laminated floor plans. Because permits are reviewed one row at a time, coordinators miss **vertical (Z-axis)** and **wind-vector** interactions between stacked steel decks:

- **Evergreen Packaging Paper Mill (Canton, NC — Sep 21, 2020, U.S. CSB)**: Simultaneous contractor hot-work and flammable resin relining across connected vessels/ductwork caused a fatal fire (2 contractor fatalities). CSB cited breakdown in SIMOPs coordination.
- **Wacker Polysilicon (Charleston, TN — Nov 13, 2020, U.S. CSB)**: Multiple independent contractor crews crowded a 5th-floor turnaround platform; an anhydrous HCl flange release blocked the sole staircase egress (1 fatality, 2 serious injuries). CSB explicitly cited the lack of a formal SIMOPs program.

Enterprise ePTW/SIMOPS platforms require $100k+ annual licensing and months of onboarding. ClearBelow delivers deterministic 4D SIMOPS clash prevention at **$0.00/month** with instant browser access and CSV batch auditing.

---

## 2. System Architecture & Trust Boundaries

```mermaid
flowchart LR
  Browser["Browser (Next.js 16 + React 19 + Three.js 3D Viewport)"]
  SSR["Amplify Gen 3 SSR (Initial Page Hydration + /api/demo/race SigV4)"]
  DataAPI["Amplify Gen 3 PostgREST Data API (/rest)"]
  Auth["Amplify Gen 3 Better Auth (/auth)"]
  PG["Managed PostgreSQL 17 (btree_gist · pgcrypto · tstzmultirange · RLS)"]

  Browser -- "anon SELECT + Zero-Write STABLE RPCs" --> DataAPI
  Browser -- "Optional workspace sign-in" --> Auth
  Browser -- "Promise.all x2 POST /api/demo/race (rate-limited)" --> SSR
  SSR -- "Ephemeral session_uuid ACID INSERT -> 201 vs 23P01 -> DELETE" --> PG
  DataAPI --> PG
  Auth --> PG
```

### Security, DoS & Reliability Guardrails
1. **Zero `anon` writes & tamper-resistant `units`**:
   - Unauthenticated visitors (`anon`) hold only `SELECT` on public CSB scenarios (`is_public = true`) and `EXECUTE` on Zero-Write `STABLE` RPCs.
   - Authenticated workspace owners cannot directly `UPDATE public.units` (preventing direct `chain_head` forgery, stale `wind_deg` bypasses, or `is_ephemeral` mutations); all unit state transitions go through `public.apply_wind_shift()`.
   - `permits.fire_blanket_z_m` is enforced by a `CHECK` constraint (`fire_blanket_z_m >= z_bottom_m and fire_blanket_z_m < z_top_m`), preventing empty `numrange` exclusion bypasses.
2. **Genuine 2-Supervisor ACID Concurrency Race (`/api/demo/race`)**:
   - Browser dispatches two truly concurrent `POST /api/demo/race` requests via `Promise.all` sharing a `raceId` (UUID) with `role: 'A' | 'B'`.
   - Next.js server route enforces a per-IP rate limit, locks `windDeg` to `315°` server-side, authenticates as `service_role` via AWS SigV4 (`fromNodeProviderChain()`, zero secret keys), and executes real `INSERT`s into `public.permits` + `public.permit_conflict_tokens` under an ephemeral unit (`is_ephemeral = true`).
   - Tx #1 returns **`201 Created` + real `txid_current()` + `sha256`**; Tx #2 returns **`409 Conflict` + `sqlstate: "23P01"` + `constraint: "pct_asym_4d_excl"`**. Non-exclusion failures return genuine error diagnostics without fabricating `23P01`.
   - Ephemeral unit rows are deleted immediately after proof capture (`ON DELETE CASCADE`) plus a 30-second TTL sweep.
3. **Why Zero-LLM in the Approval Path Is Intentional**:
   - In industrial life-safety engineering, permit approval cannot be probabilistic. ClearBelow deliberately keeps LLMs out of the approval loop so every clash check and concurrent write lock is 100% deterministic and reproducible at the PostgreSQL 17 kernel level.
4. **7-Day Basic Plan Idle Pause Protection**:
   - `.github/workflows/keepalive.yml` runs every 3 days (`0 3 */3 * *`) calling `GET <AMPLIFY_BACKEND_URL>/rest/hazard_rules?select=id&limit=1` with the publishable key (`< 0.5%` of Basic's 100 BCU-hours/month allowance).

---

## 3. PostgreSQL 17 Engine (Zero PostGIS)

All SQL lives in the 5 timestamped migrations under `migrations/`:
- `20261226000000_clearbelow_core.sql` — tables, `btree_gist` 4D exclusion constraints, 8-cell plume & 2D SAT helpers, `STABLE` RPCs, RLS policies
- `20261226000100_seed_csb_presets.sql` — 5 hazard rules + 3 U.S. CSB-modeled public scenarios + genesis SHA-256 audit hashes
- `20261226000200_grant_math_helpers.sql` — `EXECUTE` grants on pure math helpers for `SECURITY INVOKER` read RPCs
- `20261226000300_workspace_rpcs.sql` — `template_slug`, IGNITION-prioritized `apply_wind_shift`, `clone_unit_to_workspace`, `log_permit_action`
- `20261226000400_harden_rls_and_constraints.sql` — revoke direct `UPDATE` on `units` from `authenticated`, add `permits_blanket_valid` `CHECK`, preserve permit `status` on workspace clone

### Tables & Exclusion Constraints
- `public.units`, `public.hazard_rules`, `public.permits`, `public.permit_conflict_tokens`, `public.audit_events`.
- Asymmetric rules (`WHERE NOT is_symmetric`): `EXCLUDE USING gist (unit_id WITH =, rule_id WITH =, role_side WITH <>, xy_box WITH &&, z_envelope WITH &&, work_window WITH &&)` (`pct_asym_4d_excl`).
- Symmetric rules (`WHERE is_symmetric`): `EXCLUDE USING gist (unit_id WITH =, rule_id WITH =, permit_id WITH <>, xy_box WITH &&, z_envelope WITH &&, work_window WITH &&)` (`pct_sym_4d_excl`).

### RPC Surface
| Function | Mode | Roles | Purpose |
|---|---|---|---|
| `public.simulate_unit_clashes` | `STABLE` (Zero-Write) | `anon, authenticated` | Evaluates the same 8-cell `box && box` predicate + 2D SAT core for any wind angle / fire blanket |
| `public.scan_wind_rose` | `STABLE` (Zero-Write) | `anon, authenticated` | 360° 16-sector (`22.5°`) vulnerability sweep in 1 SQL query |
| `public.find_safe_slots` | `STABLE` (Zero-Write) | `anon, authenticated` | Earliest non-overlapping time slots via PG17 `tstzmultirange` set difference |
| `public.audit_csv_batch` | `STABLE` (Zero-Write) | `anon, authenticated` | Audits up to 50 CSV permits using the same 8-cell `box && box` + SAT SQL predicate in one round trip |
| `public.apply_wind_shift` | `SECURITY DEFINER` | `authenticated` | Dynamic wind update → atomically sets exposed permits (prioritizing `IGNITION`) to `AUTO_SUSPENDED`, resyncs tokens, appends SHA-256 hash |
| `public.clone_unit_to_workspace` | `SECURITY DEFINER` | `authenticated` | Clones a unit + permits into the signed-in user's RLS workspace (`owner_id = auth.uid()`) preserving permit statuses |
| `public.log_permit_action` | `SECURITY DEFINER` | `authenticated` | Appends a tamper-evident SHA-256 audit event for personal workspace permit actions |

---

## 4. Application Architecture

```text
clearbelow/
├── amplify.jsonc
├── .github/workflows/keepalive.yml
├── migrations/
│   ├── 20261226000000_clearbelow_core.sql
│   ├── 20261226000100_seed_csb_presets.sql
│   ├── 20261226000200_grant_math_helpers.sql
│   ├── 20261226000300_workspace_rpcs.sql
│   └── 20261226000400_harden_rls_and_constraints.sql
├── src/
│   ├── app/
│   │   ├── page.tsx                # Server Component hydrating initial public unit + clashes
│   │   ├── api/demo/race/route.ts  # Rate-limited SigV4 2-Supervisor ACID race endpoint
│   │   └── print/                  # Light-mode printable Shift Handover Card
│   ├── components/
│   │   ├── shift-board/            # ShiftBoard, TopBar, PermitRegister, collapsible PermitInspector, AuthDialog, IssuePermitSheet, CsvAudit, ShiftTimeline
│   │   ├── wind-panel/             # WindPanel, WindRose, CommitWind, ApprovalRace
│   │   └── viewport/               # Pure Three.js / R3F orthographic CAD viewport (3 distinct CSB silhouettes + CameraRig + ViewToolbar)
│   └── lib/                        # Amplify client, offline fallback, geometry, hazards, CSV parser, types
├── scripts/
│   └── verify-rls-and-acid.mjs     # 16-assertion automated RLS + Better Auth + 4D ACID verification script
└── docs/
    ├── DESIGN.md
    └── AMPLIFY_SKILL.md
```
