# AWS Agent Toolkit (`aws-amplify`) Verification Log

ClearBelow was built using the official **AWS Agent Toolkit** Amplify Gen 3 skill.

## 1. Installation Command & Observed Output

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
            "path": "~/.agents/skills/aws-amplify/SKILL.md"
        },
        {
            "agent": "Claude Code",
            "name": "aws-amplify",
            "path": "~/.claude/skills/aws-amplify/SKILL.md"
        }
    ]
}
```

## 2. How the `aws-amplify` Skill Shaped ClearBelow's Architecture

Reading the installed `aws-amplify` (v3) skill references directly prevented four critical pitfalls before writing application code:

1. **Zero-PostGIS Local/Cloud Parity (`references/backend-postgres-best-practices.md`)**: `postgis` is absent from the local Docker backend image while `btree_gist` and `pgcrypto` are supported in both local and cloud stacks. ClearBelow therefore implements its 4D exclusion geometry using pure PostgreSQL 17 `box × numrange × tstzrange` + `btree_gist`, guaranteeing identical behavior under `aws amplifygen3 local run` and deployed cloud environments.
2. **Exact `23P01` SQLSTATE via `service_role` (`references/backend-sdk-client.md`, `references/backend-sdk-admin.md`)**: PostgREST returns generic `WRITE_CONFLICT` to `anon`/`authenticated`, whereas a server-side `service_role` client (AWS SigV4, no secret key) receives raw PostgreSQL SQLSTATE `23P01` and constraint names for the live 2-Supervisor Concurrency Race endpoint.
3. **RLS & `db lint` Hygiene (`references/backend-auth-grants-rls.md`, `references/backend-migrations-create.md`)**: Every table uses `text` `owner_id`, `(select auth.uid())` initPlan wrapping, explicit `WITH CHECK`, zero `anon` write grants, no direct `authenticated` `UPDATE` on `public.units` (preventing `chain_head` forgery), and `set search_path = ''` on `SECURITY DEFINER` functions—verified with `aws amplifygen3 db lint --schema public,private --level warning` (`0 rows`).
4. **Basic Tier 7-Day Idle Pause & Storage Protection (`references/backend-environments.md`)**: Zero-write `STABLE` RPCs prevent Dead Tuple / 1 GB storage exhaustion during anonymous demos, and a lightweight 3-day read-only cron keeps the Basic tier database warm at $0.00/month.

## 3. Live Local & Production Verification Summary

- `aws amplifygen3 local run` + `migrations/` (5 timestamped SQL migrations): **PASSED**
- `aws amplifygen3 local db lint --schema public,private --level warning`: **0 errors, 0 warnings**
- `aws amplifygen3 db lint --env production --region us-east-1 --schema public,private --level warning`: **0 errors, 0 warnings**
- `node scripts/verify-rls-and-acid.mjs` (16 automated RLS, Better Auth, integrity, and concurrent `23P01` assertions): **16/16 PASSED**
