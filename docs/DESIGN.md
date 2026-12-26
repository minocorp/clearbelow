# ClearBelow — Architecture & Design Specification

- **Product Name**: **ClearBelow**
- **Tagline**: *"Paper permits never look down. ClearBelow locks every deck beneath your torch in PostgreSQL 17."*
- **Hackathon**: AWS Amplify Your Ideas Hackathon (2027) · Category `#workplace-efficiency` · Deadline `2027-01-15 23:59 PT` (`2027-01-16 16:59 KST`)
- **Operating Cost**: **$0.00 / month** (AWS Amplify Gen 3 Basic · `us-east-1` · Zero Bedrock · Zero PostGIS)
- **Live DB Verification**: **8/8 PG17 assertions PASSED + `aws amplifygen3 local db lint --schema public,private --level warning` 0 errors / 0 warnings** on Amplify Gen 3 Local Stack `1.2.1`.

---

## 1. Problem & Real-World Evidence

Mid-size chemical plants, paper mills, shipyards, and EPC turnaround contractors run 300–1,500-person maintenance shutdowns using paper Permit-to-Work (PTW) binders, Excel sheets, and laminated floor plans. Because permits are reviewed one row at a time, coordinators miss **vertical (Z-axis)** and **wind-vector** interactions between stacked steel decks:

- **Evergreen Packaging Paper Mill (Canton, NC — Sep 21, 2020, U.S. CSB)**: Simultaneous contractor hot-work and flammable resin relining across connected vessels/ductwork caused a fatal fire (2 contractor fatalities). CSB cited breakdown in SIMOPs coordination.
- **Wacker Polysilicon (Charleston, TN — Nov 13, 2020, U.S. CSB)**: Multiple independent contractor crews crowded a 5th-floor turnaround platform; an anhydrous HCl flange release blocked the sole staircase egress (1 fatality, 2 serious injuries). CSB explicitly cited the lack of a formal SIMOPs program and recommended CCPS publish SIMOPs lifecycle guidelines.

Enterprise ePTW/SIMOPS platforms (Sphera Control of Work, Enablon, Hexagon j5) require $100k–$1M+/yr licensing and 6–18 months of CAD/BIM onboarding. ClearBelow delivers deterministic 4D SIMOPS clash prevention at **$0/month** with 30-second CSV onboarding.

---

## 2. System Architecture & Trust Boundaries

```mermaid
flowchart LR
  Browser["Browser (Next.js 16 + React 19 + Three.js 3D Viewport)"]
  SSR["Amplify Gen 3 SSR (Next.js API Routes · service_role SigV4)"]
  DataAPI["Amplify Gen 3 PostgREST Data API (/rest)"]
  Auth["Amplify Gen 3 Better Auth (/auth)"]
  PG["Managed PostgreSQL 17 (btree_gist · pgcrypto · tstzmultirange · RLS)"]

  Browser -- "anon SELECT + STABLE RPCs (Zero-Write)" --> DataAPI
  Browser -- "Optional workspace login" --> Auth
  Browser -- "Promise.all x2 POST /api/demo/race" --> SSR
  SSR -- "Ephemeral session_uuid ACID INSERT -> 201 vs 23P01 -> DELETE" --> PG
  DataAPI --> PG
  Auth --> PG
```

### Security, DoS & Reliability Guardrails
1. **Zero `anon` writes**: Unauthenticated visitors (`anon`) hold only `SELECT` on public CSB scenarios (`is_public = true`) and `EXECUTE` on Zero-Write `STABLE` RPCs (`simulate_unit_clashes`, `scan_wind_rose`, `find_safe_slots`, `audit_csv_batch`). Zero Dead Tuples, zero 1 GB storage exhaustion risk.
2. **Genuine 2-Supervisor ACID Concurrency Race (`/api/demo/race`)**:
   - Browser dispatches two truly concurrent `POST /api/demo/race` requests via `Promise.all` sharing a `raceId` (UUID) with `role: 'A' | 'B'`.
   - Next.js server route authenticates as `service_role` via AWS SigV4 (`createClient(process.env.AMPLIFY_BACKEND_URL!, { awsCredentialsProvider: fromNodeProviderChain() })`, zero secret keys) and executes real `INSERT`s into production `public.permits` + `public.permit_conflict_tokens` under an ephemeral unit (`is_ephemeral = true`).
   - Because `service_role` receives raw PostgreSQL SQLSTATE codes (whereas `anon`/`authenticated` receive generic `WRITE_CONFLICT`), Tx #1 returns **`201 Created` + real `txid_current()` + `sha256`**, and Tx #2 returns **`409 Conflict` + `sqlstate: "23P01"` + `constraint: "pct_asym_4d_excl"`**.
   - Ephemeral unit rows are deleted immediately after proof capture (`ON DELETE CASCADE`) plus a 30-second TTL sweep on every race call (`< 100 KB` max footprint).
3. **7-Day Basic Plan Idle Pause Protection**:
   - External GitHub Actions cron runs once every 3 days (`0 3 */3 * *`) hitting `GET <AMPLIFY_BACKEND_URL>/rest/hazard_rules?select=id&limit=1` with the publishable key—preventing Basic's 7-day idle pause while consuming `< 0.5%` of the 100 BCU-hours/month allowance.
   - Frontend handles `503 DB_UNAVAILABLE` with automatic retry and graceful status banner.
4. **WAF Safety (`AWSManagedRulesCommonRuleSet`)**: Raw SQL is never transmitted over HTTP. CSV import parses files client-side into typed JSON (max 50 rows, `<= 32 KB`) before calling `POST /rest/rpc/audit_csv_batch`.

---

## 3. Verified PostgreSQL 17 Engine (Zero PostGIS)

Full verified SQL lives in [SCHEMA.sql](SCHEMA.sql). Because it uses only `btree_gist`, `pgcrypto`, and built-in PG17 types (`box`, `numrange`, `tstzrange`, `tstzmultirange`), **`aws amplifygen3 local run` and cloud Amplify Gen 3 behave 100% identically.**

### Tables
- `public.units` — 4-deck plant metadata, live wind vector (`wind_deg`, `wind_speed_kt`), `chain_head`, `is_public`, `is_ephemeral`, `owner_id text`.
- `public.hazard_rules` — N×N incompatibility matrix (`IGNITION_X_FLAMMABLE`, `CRANE_X_CRANE`, `CRANE_X_FLAMMABLE`, `RADIOGRAPHY_X_RADIO`, `CONFINED_X_IGNITION`) with `is_symmetric` and CSB references.
- `public.permits` — Shift PTWs (`ptw_code`, `hazard_type`, `deck_index`, `x_m`, `y_m`, `radius_m`, `z_bottom_m`, `z_top_m`, `fire_blanket_z_m`, `plume_length_m`, `work_window tstzrange`, `status`, `owner_id text`).
- `public.permit_conflict_tokens` — Normalized 4D exclusion table synced by `private.sync_permit_tokens()` trigger:
  - Asymmetric rules (`WHERE NOT is_symmetric`): `EXCLUDE USING gist (unit_id WITH =, rule_id WITH =, role_side WITH <>, xy_box WITH &&, z_envelope WITH &&, work_window WITH &&)` (`pct_asym_4d_excl`).
  - Symmetric rules (`WHERE is_symmetric`): `EXCLUDE USING gist (unit_id WITH =, rule_id WITH =, permit_id WITH <>, xy_box WITH &&, z_envelope WITH &&, work_window WITH &&)` (`pct_sym_4d_excl`).
  - Boundary & angle precision: half-open `numrange(z_bot, z_top, '[)')`, `1e-5` XY epsilon inset, and **8 stepped `box` cells** along the downwind vector rendered on the 3D viewport alongside the smooth SAT core (`sat_box_intersects_plume`) for **0% visual-vs-DB desync**.
- `public.audit_events` — Tamper-evident `pgcrypto` SHA-256 hash chain serialized with `SELECT chain_head ... FOR UPDATE`.

### RPC Surface
| Function | Mode | Roles | Purpose |
|---|---|---|---|
| `public.simulate_unit_clashes` | `STABLE` (Zero-Write) | `anon, authenticated` | Live 4D GiST buffer + 2D SAT clash check for any wind angle / fire blanket (~11–35 ms local) |
| `public.scan_wind_rose` | `STABLE` (Zero-Write) | `anon, authenticated` | 360° 16-sector (`22.5°`) vulnerability sweep in 1 SQL query |
| `public.find_safe_slots` | `STABLE` (Zero-Write) | `anon, authenticated` | Earliest non-overlapping time slots via PG17 `tstzmultirange` set difference |
| `public.audit_csv_batch` | `STABLE` (Zero-Write) | `anon, authenticated` | Audits up to 50 imported CSV PTWs in one PG17 4D GiST pass (~19 ms local) |
| `public.apply_wind_shift` | `SECURITY DEFINER` | `authenticated` | Dynamic wind update → atomically sets exposed permits (prioritizing `IGNITION`) to `AUTO_SUSPENDED (STOP_WORK)`, resyncs tokens, appends SHA-256 hash |
| `public.clone_unit_to_workspace` | `SECURITY DEFINER` | `authenticated` | Clones a public CSB unit + permits into the signed-in user's RLS workspace (`owner_id = auth.uid()`) and appends a `WORKSPACE_CLONED` SHA-256 event |
| `public.log_permit_action` | `SECURITY DEFINER` | `authenticated` | Appends a tamper-evident SHA-256 audit event for personal workspace permit lifecycle actions |

---

## 4. Modular Frontend & 3D Viewport Contract (Claude Code / Opus 5.6 Handoff)

The 3D plant viewport is isolated behind a pure TypeScript prop boundary (`PlantViewport3D.tsx`) with zero Amplify, fetch, or DB imports—allowing high-craft Three.js / React Three Fiber development (e.g., via Claude Code Opus 5.6) completely decoupled from backend plumbing.

### Project Layout
```text
clearbelow/
├── amplify.jsonc
├── migrations/
│   ├── 20261226000000_clearbelow_core.sql
│   └── 20261226000100_seed_csb_presets.sql
├── src/
│   ├── lib/
│   │   ├── amplify.ts              # Browser client + typed RPC wrappers
│   │   ├── offline.ts              # Same functions without a backend, for static previews
│   │   ├── plan.ts                 # Shift plan (wind, blanket, moved slot) -> checks and visuals
│   │   ├── geometry.ts             # Exact JS mirror of SQL build_hazard_boxes()
│   │   ├── hazards.ts              # Hazard, rule and status labels and colors
│   │   ├── types.ts                # Shared strict domain types
│   │   └── csv.ts                  # CSV validation, parser + 50-row sample
│   ├── app/
│   │   ├── page.tsx                # Shift board
│   │   ├── api/demo/race/route.ts  # Concurrent 2-Supervisor ACID race endpoint
│   │   └── print/                  # Shift handover briefing card
│   └── components/
│       ├── Sheet.tsx               # Modal and slide-over shell
│       ├── shift-board/            # Board state, register, status strip, timeline, CSV audit
│       ├── wind-panel/             # Wind rose, mitigations, approval race
│       └── viewport/               # Three.js scene behind PlantViewport3D props
├── scripts/
│   └── verify-rls-and-acid.mjs     # Automated Data API RLS + 23P01 proof script
└── docs/
    ├── DESIGN.md
    ├── SCHEMA.sql
    ├── AMPLIFY_SKILL.md
    └── mockup/index.html
```

### Strict TypeScript Interface (`PlantViewport3D.tsx`)
```ts
export interface HazardBox2D {
  minX: number; minY: number; maxX: number; maxY: number;
}

export interface PermitVisual {
  id: string;
  ptwCode: string;
  title: string;
  hazardType: 'IGNITION' | 'FLAMMABLE_OPEN' | 'CRANE_LIFT' | 'RADIOGRAPHY' | 'CONFINED_SPACE' | 'COLD_WORK' | 'SCAFFOLD';
  deckIndex: number;
  x: number; y: number; radius: number;
  zBottom: number; zTop: number;
  fireBlanketZ: number | null;
  plumeLength: number; plumeW0: number; plumeW1: number;
  status: 'ACTIVE' | 'AUTO_SUSPENDED' | 'CLASH' | 'SHIELDED';
  gistBoxes: HazardBox2D[]; // Exact 8-cell footprint matching SQL build_hazard_boxes()
}

export interface ClashVisual {
  ruleId: string;
  permitAId: string;
  permitBId: string;
  satCoreHit: boolean;
  gistBufferHit: boolean;
  zOverlapMin: number;
  zOverlapMax: number;
  impactPoint: { x: number; y: number; z: number };
}

export interface PlantViewport3DProps {
  unit: { widthM: number; depthM: number; deckHeightsM: number[] };
  windDeg: number;
  windSpeedKt: number;
  currentHour: number; // 6.0 .. 18.0
  permits: PermitVisual[];
  clashes: ClashVisual[];
  selectedPermitId: string | null;
  onSelectPermit: (id: string) => void;
  showGistBuffer: boolean;
}
```

### 3D Art Direction (Opus 5.6 Brief)
- **Aesthetic**: Industrial dark SCADA (`#080b10` background), structural steel I-beam stanchions, translucent grated steel decks (`Deck 0..3`, `4×4` bay grid), subtle pipe racks, stairwell tower (critical for the Wacker egress scenario), and crisp floating elevation markers.
- **Camera**: Smooth damped 3/4 isometric-perspective orbit camera with subtle zoom/pan and double-click reset.
- **Visual Physics**:
  - `IGNITION`: volumetric amber spark-drop prism (`zTop → fireBlanketZ ?? zBottom`) + instanced glowing sparks that visibly deflect/stop when the emerald **Deck 2 Fire Blanket Barrier** plate slides into place.
  - `FLAMMABLE_OPEN`: animated billowing translucent cyan→crimson (on clash) gas plume aligned to `windDeg`, wrapped by crisp dashed **8-cell `PG17 Exclusion Safety Buffer` wireframes** drawn straight from `permit.gistBoxes`.
  - `CRANE_LIFT`: rotating overhead crane boom + translucent violet drop cylinder.
  - `CLASH`: pulsing crimson ring + crisp 3D-anchored HUD callout at `clash.impactPoint`.
- **Zero External Assets**: 100% procedural geometries/shaders, `dpr={[1, 2]}`, 60fps on integrated GPU, instant WebGL fallback.

---

## 5. Shipped UI / UX Craft Features

All core and stretch engineering workflows are implemented directly in Next.js 16 + Three.js:
1. **3 Distinct Procedural 3D Plant Silhouettes + CAD Toolbar**: Unique geometries for Alkylation Unit 4, Polysilicon Access Structure (graphite heat-exchanger bank + highlighted sole egress stair), and Downflow Bleaching Tower (central cylindrical tower + wrap-around catwalks + overhead duct), with `Iso` / `Top` / `Side` / `Reset` camera presets and an `8-cell PG17 buffer` overlay toggle.
2. **4D SQL Tuple & SHA-256 Audit Chain Inspector**: Live left-rail dock displaying actual rows from `public.permit_conflict_tokens` (`rule_id`, `role_side`, `xy_box`, `z_envelope`, `work_window`) and linked SHA-256 hashes from `public.audit_events`.
3. **Better Auth + RLS Personal Workspace**: Optional one-step sign-in/sign-up to clone any preset into a private `owner_id = auth.uid()` workspace, issue permits under live PG17 4D GiST enforcement (`409 WRITE_CONFLICT`), and commit wind shifts with atomic `AUTO_SUSPENDED` cascades.
4. **CSV 50-Row Audit Drawer & Printable Shift Handover Card (`/print`)**: Client-side validated CSV audit (~19 ms local PG17 round trip) and high-contrast light `@media print` sheet listing active permits, safe wind sectors, and the `pgcrypto` SHA-256 chain head.

---

## 6. 21-Day Execution Roadmap & Ship Gate

| Phase | Target Window | Deliverables | Exit Gate |
|---|---|---|---|
| **1. Bootstrap & Cloud Smoke** | Day 1–2 | Next.js 16 + `amplify.jsonc`, migrations `001` & `002`, first `aws amplifygen3 deploy` (`preview`, `us-east-1`) | Live HTTPS URL, `db lint --level error` = 0, `verify-rls-and-acid.mjs` passes on cloud |
| **2. Backend & Shift Board** | Day 3–6 | All 5 RPCs via `@aws-amplifygen3/backend-client-js`, `/api/demo/race` (`201` vs `409 PG 23P01`), 360° Wind-Rose, CSV 50-row drawer, `/print` Shift Card, optional Better Auth workspace, 3-day keep-alive cron | Real DevTools `201` vs `409` verified, zero console errors |
| **3. 3D Viewport Craft (Opus 5.6)** | Day 7–11 | `PlantViewport3D.tsx` built with Three.js / R3F per Section 4 contract; desktop + `390px` mobile QA | 3-second muted capture passes keynote visual test |
| **4. Production & Ship Gate** | Day 12–15 | Deploy `production`, incognito zero-login test, cold-start retry test, fresh-clone `aws amplifygen3 local run` README verification | 100% Ship Gate dry run green |
| **5. Video, Article & Submit** | Day 16–19 | <3 min public YouTube video (verbal competition mention, `#AWSAmplifyCompetition` first line of description, 3–5s Agent Toolkit proof), 1,200+ word Builder Center article (all 7 required items + `$0.00/mo` cost), submit 48h early | Submitted by `2027-01-13` |
