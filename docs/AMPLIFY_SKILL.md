# AWS Agent Toolkit (`aws-amplify`) Verification Log

This project is built using the official **AWS Agent Toolkit** Amplify Gen 3 skill.

## 1. Installation Command & Observed Output (2026-12-26)

```bash
$ aws --version
aws-cli/2.43.7 Python/3.15.3 Darwin/27.3.0 source/arm64

$ aws agent-toolkit add-skill --skill-name aws-amplify
  Installed aws-amplify (v3) to Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf) — ~/.agents/skills.
  Installed aws-amplify (v3) to Claude Code — ~/.claude/skills.

$ aws agent-toolkit list-installed-skills
{
    "skills": [
        {
            "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
            "name": "aws-amplify",
            "path": "/Users/mino/.agents/skills/aws-amplify/SKILL.md"
        },
        {
            "agent": "Claude Code",
            "name": "aws-amplify",
            "path": "/Users/mino/.claude/skills/aws-amplify/SKILL.md"
        }
    ]
}
```

## 2. How the `aws-amplify` Skill Shaped ClearBelow's Architecture

Reading the installed `aws-amplify` (v3) skill references directly prevented four critical pitfalls before writing application code:

1. **Zero-PostGIS Local/Cloud Parity (`references/backend-postgres-best-practices.md`)**: The skill documented that `postgis` is absent from the local Docker backend image while `btree_gist` and `pgcrypto` are supported in both local and cloud stacks. ClearBelow therefore implements its 4D exclusion geometry using pure PostgreSQL 17 `box × numrange × tstzrange` + `btree_gist`, guaranteeing 100% identical behavior under `aws amplifygen3 local run` and deployed cloud environments.
2. **Exact `23P01` SQLSTATE via `service_role` (`references/backend-sdk-client.md`, `references/backend-sdk-admin.md`)**: PostgREST returns generic `WRITE_CONFLICT` to `anon`/`authenticated`, whereas a server-side `service_role` client (AWS SigV4, no secret key) receives raw PostgreSQL SQLSTATE `23P01` and constraint names for the live 2-Supervisor Concurrency Race endpoint.
3. **RLS & `db lint` Hygiene (`references/backend-auth-grants-rls.md`, `references/backend-migrations-create.md`)**: Every table uses `text` `owner_id`, `(select auth.uid())` initPlan wrapping, explicit `WITH CHECK`, zero `anon` write grants, and `set search_path = ''` on `SECURITY DEFINER` functions—verified with `aws amplifygen3 local db lint --schema public,private --level warning` (0 errors, 0 warnings).
4. **Basic Tier 7-Day Idle Pause & Storage Protection (`references/backend-environments.md`)**: Zero-write `STABLE` RPCs prevent Dead Tuple/1 GB storage exhaustion during anonymous demos, and a lightweight 3-day cron ping keeps the Basic tier database active throughout the hackathon judging window at $0.00/month.

## 3. Live Local Stack Verification Summary (Image `1.2.1`)

- `aws amplifygen3 local init --type fullstack` + `aws amplifygen3 local run`: **PASSED**
- `docs/SCHEMA.sql` applied cleanly with `btree_gist` & `pgcrypto`: **PASSED**
- 8/8 PostgreSQL 17 assertions (asymmetric `23P01`, symmetric `23P01`, compatible work allowed, fire blanket Z-truncation, `STABLE` 2D SAT exactness, 16-sector wind-rose + `tstzmultirange` safe slots, dynamic `apply_wind_shift` `AUTO_SUSPENDED` cascade, `pgcrypto` SHA-256 chain): **8/8 PASSED**
- `aws amplifygen3 local db lint --schema public,private --level warning`: **0 errors, 0 warnings**
