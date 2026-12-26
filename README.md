# ClearBelow

**Paper permits never look down.** ClearBelow is a 4D (space × deck elevation × wind × time) plant SIMOPS safety control board enforced at the database kernel level by **PostgreSQL 17 GiST exclusion constraints** on **AWS Amplify Gen 3** ($0/month Basic tier).

Built for the **AWS Amplify Your Ideas Hackathon (2027)** (`#workplace-efficiency`).

## What Problem It Solves

During industrial turnarounds (chemical plants, paper mills, shipyards, EPC maintenance), hundreds of contractor crews work simultaneously across stacked steel decks. Paper Permit-to-Work (PTW) binders and 2D spreadsheets evaluate permits in isolation—so Deck 3 welding sparks drop straight into a Deck 1 flange-opening gas plume carried downwind. Enterprise 3D SIMOPS suites cost $150k+/yr and take months to roll out.

ClearBelow brings 4D physical conflict prevention to any turnaround coordinator in a single public URL—with **zero login required to test** and **$0/month operating cost**.

## Core Capabilities

- **4D Isometric Plant Control Board**: Interactive 4-deck unit showing vertical spark-drop prisms (Z-axis), downwind gas plumes, PG17 8-cell exclusion safety buffers, and live `23P01` collision callouts.
- **Database-Level 4D ACID Interlock (Zero PostGIS)**: Pure PostgreSQL 17 `btree_gist` (`box × numrange × tstzrange`) with split asymmetric (`role_side <>`) and symmetric (`permit_id <>`) `EXCLUDE USING gist` constraints—blocking concurrent unsafe approvals with zero MVCC write-skew and 100% parity between `aws amplifygen3 local run` and cloud.
- **Live 2-Supervisor Concurrent Race Proof**: Fires two genuine concurrent `Promise.all` approval requests to Amplify Gen 3 Postgres 17, proving HTTP `201 COMMIT` vs `409 (PG 23P01 exclusion_violation)`.
- **360° Wind-Rose Scan & `STOP WORK` Cascade**: Sweeps all 16 compass sectors in one SQL query, auto-suspends exposed permits on wind shifts, and computes earliest safe slots with PG17 `tstzmultirange`.
- **Shift Operations Wedge**: 50-row CSV batch PTW audit (<3s) and printable Shift Handover Briefing Card with `pgcrypto` SHA-256 tamper-evident hash chain.

## Documentation

- [Architecture & Design Specification](docs/DESIGN.md) — system boundaries, verified PG17 engine, 3D viewport handoff contract, UI polish plan, and 21-day roadmap.
- [Verified PostgreSQL 17 Schema](docs/SCHEMA.sql) — live-tested migration SQL (`8/8` assertions passed, `db lint` 0 errors / 0 warnings).
- [AWS Agent Toolkit Proof](docs/AMPLIFY_SKILL.md) — `aws-amplify` skill installation and verification log.
- [Interactive Prototype Mockup](docs/mockup/index.html) — standalone clickable HTML/Canvas UI draft.

## License

[MIT](LICENSE)
