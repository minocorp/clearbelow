You are the Lead Design Engineer & 3D Graphics Architect building the production frontend and Three.js 3D viewport for **ClearBelow** — a 4D (space × deck elevation × wind × time) industrial plant SIMOPS safety control board running on **AWS Amplify Gen 3 + PostgreSQL 17** (`#workplace-efficiency`, AWS Amplify Your Ideas Hackathon 2027, aiming for $15,000 Category Champion + re:Invent 2027 showcase).

## 1. Existing Verified Codebase (Read These First!)
The PostgreSQL 17 backend, migrations, geometry mirror, CSV parser, and concurrent ACID race API are ALREADY built and live-verified (0 `db lint` errors, real `23P01` verified). Read these files before writing any code:
- `docs/DESIGN.md`
- `src/lib/types.ts`
- `src/lib/geometry.ts`
- `src/lib/amplify.ts`
- `src/lib/csv.ts`
- `src/app/api/demo/race/route.ts`

DO NOT modify `migrations/`, `amplify.jsonc`, or `src/app/api/demo/race/route.ts`. Wire the UI directly to `src/lib/amplify.ts`, `src/lib/geometry.ts`, `src/lib/csv.ts`, and `/api/demo/race`.

---

## 2. Aesthetic Direction & Strict Anti-AI-Slop Laws

Approach this like a world-class industrial design studio crafting a **mission-critical refinery DCS / architectural CAD instrument panel** (inspired by Dieter Rams / Braun instruments, Honeywell Experion control rooms, and architectural isometric drafting plates).

### HARD BANS (Zero AI Slop — Any Violation Fails Design Review)
1. **NO SaaS dark-mode card slop**: Do NOT chop the page into floating `rounded-xl` cards with `shadow-lg` and uniform glowing borders. Use a **flat, tight, orthogonal multi-pane instrument grid** separated by crisp 1px structural rules (`#222834`). Keep border radius restrained (`2px`–`4px` for controls, `0px` for structural panes).
2. **NO purple/indigo/blue decorative gradients**: Zero radial purple corner blobs, zero `from-indigo-500 to-purple-600` buttons, zero glassmorphism blur clutter over data.
3. **NO LLM template chrome**:
   - Do NOT put tracked-out ALL-CAPS eyebrow labels above every section (`PTW SHIFT BOARD`, `ACID CONCURRENCY PROOF`, `360° WIND-ROSE SCAN`). Use clean **sentence-case** headings (`Shift permits`, `Wind exposure`, `Concurrent approval lock`).
   - Do NOT chain metadata with middle dots (`A · B · C`). Use clean tabular columns or spacing.
   - Do NOT build titles as `Word — fragment` with spaced em dashes.
   - Do NOT append `→` arrows to buttons or links.
   - Do NOT wrap random decorative Lucide icons in pastel circles. Only use minimal functional glyphs (status dot, wind needle, shield, print).
4. **NO generic default fonts**: Load **`IBM Plex Sans`** (weights 400, 500, 600) and **`IBM Plex Mono`** (weights 400, 500, 600) via `next/font/google` in `src/app/layout.tsx`. Apply `tabular-nums` to EVERY coordinate, elevation, degree, timestamp, latency, and SQLSTATE readout.
5. **Restraint — Spend Boldness in ONE Place**:
   - The **central 3D 4-Deck Industrial Plant Viewport** (~58–62% of desktop width) is the sole visual spectacle.
   - Everything surrounding it is quiet, flat matte charcoal (`#0A0C10` canvas, `#101319` rail surface, `#161B23` active row, `#E8EDF5` primary ink, `#8B95A5` muted ink).
   - Reserve saturated color **STRICTLY for physical safety states**:
     - `#F59E0B` (Welding / Ignition Amber)
     - `#06B6D4` (Flammable Vapor / Gas Plume Cyan)
     - `#EF4444` (Critical `23P01` Clash / Stop-Work Red)
     - `#10B981` (Verified Clear / Fire Blanket Emerald)
     - `#94A3B8` (Neutral Cold Work / Scaffold Steel)

### Copywriting Discipline
- Active verbs, sentence case, plain industrial English: `"Deploy fire blanket"`, `"Move to safe slot"`, `"Run 2-supervisor race"`, `"Audit 50-permit CSV"`, `"Print shift card"`.
- Zero marketing hype or self-congratulatory badges (`"Zero Smoke & Mirrors"` is banned in UI copy; let the real HTTP `201` vs `409 PG 23P01` and real SQLSTATE speak for itself!).

---

## 3. The Centerpiece: `src/components/viewport/PlantViewport3D.tsx`

Build a genuinely breathtaking, 60fps, **100% procedural** Three.js / React Three Fiber (`@react-three/fiber` + `@react-three/drei`) 3D industrial plant unit. Load it with `next/dynamic(..., { ssr: false })` and include an ErrorBoundary/WebGL fallback so it never crashes in headless browsers.

### Required 3D Craft Details
1. **True Isometric Orthographic Camera**:
   - `<OrthographicCamera makeDefault position={[46, 38, 46]} zoom={14} near={-100} far={300} />` (auto-scaled cleanly to container aspect ratio so the entire 40m × 40m × 15m unit fits comfortably with breathing room on both 1440×900 desktop and 390px mobile).
   - Smooth damped `<OrbitControls enableDamping dampingFactor={0.08} minZoom={8} maxZoom={28} maxPolarAngle={Math.PI / 2.15} />` + clean `"Reset view"` button.
2. **Architectural Steel Plant Structure (NOT four empty flat squares!)**:
   - Ground concrete slab (`42m × 42m`) with crisp etched 4×4 structural bay grid (`A1`–`D4`) and subtle steel perimeter curbing.
   - 4 stacked industrial steel decks at `unit.deckHeightsM` (`0.0m, 4.7m, 9.4m, 14.1m`): perimeter I-beam edge frames, translucent dark steel-grating floor plates (`opacity ~0.22–0.32` so you can clearly see vertical spark drops and lower-deck plumes through every floor!), vertical steel H-columns at the perimeter bays, an **overhead pipe rack truss** on Deck 3, a **vertical process vessel / column** and a **single exterior stairwell egress tower** on one side (so the Wacker Polysilicon egress hazard reads visually!).
   - Clean crisp deck elevation callouts (`Deck 0 · 0.0m` .. `Deck 3 · 14.1m`) pinned cleanly to the left structural edge without clipping.
3. **Multi-Point Atmospheric Industrial Lighting**:
   - `<hemisphereLight args={['#b8d0eb', '#12161e', 0.65]} />`
   - Warm key `<directionalLight position={[32, 48, 28]} intensity={2.1} color="#fff4e4" castShadow />`
   - Cool rim `<directionalLight position={[-28, 20, -24]} intensity={0.75} color="#7dd3fc" />`
   - Localized subtle `<pointLight>` at active ignition (`#f59e0b`) and active clash (`#ef4444`) coordinates so steel girders physically catch the amber glow and red clash reflection!
4. **Physical 4D Hazard Visualizations (Exact Match to PostgreSQL 17)**:
   - **`IGNITION` (Hot-Work)**: Volumetric tapered amber spark-drop prism extending vertically from `zTop` down to `fireBlanketZ ?? zBottom`, filled with an animated `InstancedMesh` of ~90 falling golden-amber welding sparks that physically stop/scatter when hitting the emerald **Deck 2 Fire Blanket Barrier** plate (`fireBlanketZ !== null`).
   - **`FLAMMABLE_OPEN` (Gas Plume)**: Animated billowing translucent vapor plume (layered soft tapered geometry / procedural shader flowing downwind along `windDeg + 180°`), shifting smoothly from cyan (`#06b6d4`) when clear to warning crimson (`#ef4444`) when intersecting ignition.
   - **Exact PG17 8-Cell Exclusion Safety Buffer**: Render crisp wireframe boxes directly from `permit.gistBoxes` (which comes from `buildHazardBoxes()` — 1:1 identical to Postgres SQL!) at the permit's `zBottom..zTop` elevation whenever `showGistBuffer` is enabled. This makes the database's exact 4D `box × numrange` exclusion geometry visibly provable!
   - **`CRANE_LIFT`**: Sleek steel jib boom + translucent violet-slate load-drop cylinder (`#818cf8`) with subtle swing indicator.
   - **4D Clash Intersection**: At each `clash.impactPoint`, render a pulsing crimson intersection ring + crisp `Html` floating tag (`23P01 Clash` + permit pair) that stays cleanly inside the viewport.
   - **Click-to-select**: Clicking any permit marker or hazard volume calls `onSelectPermit(id)` and subtly highlights that permit's geometry.

---

## 4. Complete Application Features (Zero-Login Live Experience)

Build clean modular components under `src/components/` and wire them in `src/app/page.tsx` + `src/app/print/page.tsx`:

1. **Zero-Login Live Load + Graceful Fallback**:
   - On mount, fetch the 3 CSB-modeled public presets via `fetchPublicUnits()` and `fetchUnitPermits(unit.id)`, then immediately run `simulateClashes()` (at `unit.forecast_wind_deg` so the afternoon wind-shift clash is immediately visible!) and `scanWindRose()` + `findSafeSlots()`.
   - Remember: when `AMPLIFY_BACKEND_URL` is configured (local or deployed), EVERY clash check, wind-rose scan, safe-slot calculation, CSV batch audit, and 2-supervisor race MUST hit the **real Amplify Gen 3 PostgreSQL 17 backend** and display real measured latency in ms. (Only if `AMPLIFY_BACKEND_URL` is empty during a static preview without a running backend, gracefully degrade with a clear `"Offline preview"` indicator so the UI still renders cleanly.)
2. **Clean 3-Panel Control Board (`1440×900` fits 100vh with zero outer scroll; cleanly stacks on `390px` mobile)**:
   - **Top Instrument Bar (`48px`)**: Crisp geometric `ClearBelow` emblem + 3 CSB scenario switcher tabs (`Alkylation Unit 4`, `Polysilicon Access Structure`, `Downflow Bleaching Tower`) + compact live Postgres 17 latency indicator (`PG17 · 6.2 ms`) + `Audit CSV` button + `Print shift card` link.
   - **Left Panel (`300px`, Shift Permits Register)**:
     - Compact 3-column numerical telemetry bar: `Active permits`, `4D clashes`, `Safe wind sectors (x/16)`.
     - Tight tabular list of permits with crisp left status bar (`Clash`, `Stop work`, `Shielded`, `Active`), permit code, title, deck elevation, time window, and contractor. Clicking selects & highlights in 3D.
     - Quiet bottom citation block showing the real U.S. CSB incident reference (`unit.csb_citation`) and truncated `pgcrypto` SHA-256 chain head.
   - **Center Stage**:
     - Compact top status strip (turns crimson on active clash with 1-click `"Deploy fire blanket"` and `"Move to safe slot"` actions; turns emerald when clear explaining why—fire blanket Z-truncation, safe-slot reschedule, or clear wind vector).
     - Full-height **`PlantViewport3D`** canvas with subtle bottom-left toggle (`Show PG17 8-cell buffer`) and compact bottom-right 3-step quick-guide pills (`1. Turn wind`, `2. Mitigate`, `3. Test ACID lock`) that check off as the user tries each action!
     - Bottom **Shift Timeline Scrubber** (`06:00`–`19:00`) displaying horizontal permit time bars + green hatched `tstzmultirange` safe windows computed by PostgreSQL 17.
   - **Right Instrument Rail (`308px`)**:
     - **Wind exposure**: Interactive draggable **360° 16-Sector Wind-Rose** SVG/Canvas driven directly by real `scanWindRose()` data (red danger sectors vs muted emerald safe sectors, rotating cyan wind needle) + degree readout (`315° NW`) + slider. Include a `"Morning wind (135°)"` vs `"Forecast shift (315°)"` quick toggle so the user immediately sees how an approved morning shift turns lethal on an afternoon wind shift!
     - **Mitigations**: Clean mechanical toggles for `Deck 2 fire blanket` (truncates `z_envelope` to `[9.4m, 14.1m)`) and `Safe slot snap` (applies the earliest `findSafeSlots()` window from PG17 `tstzmultirange`).
     - **Concurrent approval lock**: Clean trigger button `"Run 2-supervisor race"` opening the split-screen ACID proof modal.
3. **Live 2-Supervisor Concurrent ACID Race Modal**:
   - Clicking `"Run 2-supervisor race"` generates `raceId = crypto.randomUUID()`, fires **`Promise.all([fetch('/api/demo/race', role A), fetch('/api/demo/race', role B)])`** concurrently, then calls `DELETE /api/demo/race?raceId=...` to clean up the ephemeral session.
   - Renders side-by-side live HTTP telemetry for Supervisor A (`PTW-2041`, Deck 3 Hot-Work) vs Supervisor B (`PTW-2042`, Deck 1 Flange Break): exact HTTP status (`201 Created` vs `409 Conflict`), measured ms, real PostgreSQL `txid_current()`, real `sha256` hash, and exact **`sqlstate: "23P01"`** + **`constraint: "pct_asym_4d_excl"`**. Include a `"Re-run race"` button.
4. **CSV 50-Permit Batch Audit Drawer**:
   - Slide-over drawer allowing `.csv` file upload OR 1-click `"Load 50-permit turnaround sample"` (`buildSampleTurnaroundCsv()`).
   - Parses client-side (`parseTurnaroundCsv`) and calls live `auditCsvBatch(windDeg, permits)` on Postgres 17.
   - Shows real audit duration (ms), total permits checked (`50`), and a crisp table of every caught 4D clash (`rule_id`, severity, permit pair, Z-overlap range, SAT core vs GiST buffer).
5. **Printable Shift Handover Briefing Card (`/print`)**:
   - Dedicated clean `@media print` route (`src/app/print/page.tsx`) receiving `?unit=<slug>&wind=<deg>&blanket=<0|1>` (or loading the active unit from Amplify Gen 3), styled as an authentic high-contrast black-on-white industrial shift handover sheet with a `"Print briefing card"` button, permit table, wind-rose safe sector summary, clash status, and `pgcrypto` SHA-256 verification hash.

---

## 5. Self-Critique & Verification Gate (Mandatory Before Finishing)

After building all files:
1. Run `npm run typecheck` and `npm run build` — fix EVERY TypeScript, ESLint, or Next.js build error until exit code is `0`.
2. Audit your own CSS/JSX against the Anti-Slop Hard Bans in Section 2 (verify zero purple gradients, zero `·` middle-dot chains in headings, zero ALL-CAPS eyebrows, zero `→` on buttons, crisp `tabular-nums`, proper responsive stacking at `390px`).
3. Leave the repository clean, compiling, and ready for live verification.
