# ClearBelow

**Live Demo (Zero Login Required):** [https://clearbelow.amplify.app](https://clearbelow.amplify.app)

**Paper permits never look down.** ClearBelow is a 4D (space × deck elevation × wind × time) industrial plant SIMOPS safety control board enforced at the database kernel level by **PostgreSQL 17 GiST exclusion constraints** on **AWS Amplify Gen 3** ($0.00/month Basic tier).

Built for the **AWS Amplify Your Ideas Hackathon (2027)** (`#workplace-efficiency`).

## What Problem It Solves

During industrial turnarounds (chemical plants, paper mills, shipyards, EPC maintenance), hundreds of contractor crews work simultaneously across stacked steel decks. Paper Permit-to-Work (PTW) binders and 2D spreadsheets evaluate permits in isolation—so Deck 3 welding sparks drop straight into a Deck 1 flange-opening gas plume carried downwind. Enterprise 3D SIMOPS suites cost $100k+/yr and take months to roll out.

ClearBelow brings deterministic 4D physical conflict prevention to any turnaround coordinator in a single public URL—with **zero login required to inspect and test**, optional **Better Auth + RLS personal workspaces**, and **$0.00/month operating cost**.

## Core Capabilities

- **3 Distinct 3D CSB Plant Scenarios**: Procedural Three.js orthographic CAD viewport (`Iso` / `Top` / `Side` camera presets, zero external textures/models) featuring **Alkylation Unit 4** (pipe rack + reactor vessel), **Polysilicon Access Structure** (graphite heat-exchanger bank + highlighted sole egress stair tower modeled on CSB Wacker 2020), and **Downflow Bleaching Tower** (cylindrical bleaching tower + wrap-around catwalks + overhead duct modeled on CSB Evergreen Packaging 2020).
- **Database-Level 4D ACID Interlock (Zero PostGIS)**: Pure PostgreSQL 17 `btree_gist` (`box × numrange × tstzrange`) with split asymmetric (`role_side <>`) and symmetric (`permit_id <>`) `EXCLUDE USING gist` constraints—blocking concurrent unsafe approvals with zero MVCC write-skew and 100% parity between `aws amplifygen3 local run` and cloud.
- **Live 4D SQL Tuple & SHA-256 Audit Chain Inspector**: Displays the exact rows stored in `public.permit_conflict_tokens` (`rule_id`, `role_side`, `xy_box`, `z_envelope`, `work_window`) alongside the tamper-evident `pgcrypto` SHA-256 chain in `public.audit_events`.
- **Live 2-Supervisor Concurrent Race Proof**: Fires two genuine concurrent `Promise.all` approval requests to Amplify Gen 3 Postgres 17 via SigV4 `service_role`, proving HTTP `201 Created` (`txid_current()`) vs `409 Conflict` (`SQLSTATE 23P01`, constraint `pct_asym_4d_excl`).
- **Optional Better Auth + RLS Personal Workspace**: Sign in or create an account in one step to clone any CSB preset into your private RLS-isolated workspace (`owner_id = (select auth.uid())`), issue new permits under live PG17 4D GiST rejection (`409 WRITE_CONFLICT`), and commit dynamic wind shifts (`apply_wind_shift` → atomic `AUTO_SUSPENDED` `STOP WORK` cascade + SHA-256 audit link).
- **360° Wind-Rose Scan, 50-Permit CSV Audit & Printable Shift Card**: Sweeps all 16 compass sectors in one SQL query, computes earliest safe windows with PG17 `tstzmultirange`, audits 50 turnaround permits in one round trip (~19 ms local), and prints a light-mode `/print` Shift Handover Briefing Card.

## Observed Latency & Cost

- **Local Amplify Gen 3 Stack (`localhost:3001`)**: `simulate_unit_clashes` ~11–35 ms, 50-row `audit_csv_batch` ~19 ms, concurrent 2-supervisor ACID race ~18–26 ms.
- **Cloud Amplify Gen 3 (`us-east-1`, measured from Seoul, KR)**: concurrent `/api/demo/race` (`201 Created` vs `409 PG 23P01`) ~336–391 ms full round-trip including cross-Pacific RTT and SigV4 execution (`https://clearbelow.amplify.app`).
- **Monthly Operating Cost**: **$0.00/month** on AWS Amplify Gen 3 Basic (zero Bedrock calls, zero paid third-party APIs, zero `anon` writes, 3-day read-only GitHub Actions keep-alive cron preventing the 7-day Basic idle pause).

## Run Locally

Prerequisites: Node.js 20+, Docker (OrbStack / Docker Desktop), and AWS CLI v2 with `aws amplifygen3`.

```bash
npm ci
aws amplifygen3 local run
```

`aws amplifygen3 local run` starts local PostgreSQL 17, Better Auth, PostgREST Data API (`http://localhost:3001`), applies all 4 migrations in `migrations/`, and launches Next.js at `http://localhost:3000`.

To run the automated RLS + 4D ACID verification suite against the local stack:

```bash
node scripts/verify-rls-and-acid.mjs
```

## Documentation

- [Architecture & Design Specification](docs/DESIGN.md) — system boundaries, verified PG17 engine, 3D viewport contract, and Ship Gate checklist.
- [Verified PostgreSQL 17 Schema](docs/SCHEMA.sql) — core DDL and constraints (`db lint --schema public,private --level warning` 0 errors / 0 warnings).
- [AWS Agent Toolkit Proof](docs/AMPLIFY_SKILL.md) — `aws-amplify` skill installation and usage record.

## License

[MIT](LICENSE)
