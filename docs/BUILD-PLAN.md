# Build plan

Six phases, each ending at a checkpoint Dom approves before the next starts. Code runs in Claude Code in this repo. The PRD, architecture doc, screen designs and motion pieces are already done as studio artifacts.

| Phase | Who | Output | Checkpoint |
| --- | --- | --- | --- |
| 0. Repo setup | Dom | GitHub repo, Vercel project, these docs committed | Repo exists, preview deploy builds |
| 1. Foundation | lead, seed | Scaffold, tokens, DataStore interface, rules module, LocalStore, seed, role switcher | Admin map shows seeded Williamsburg; rules tests pass |
| 2. Role builds | resident-builder, operator-builder, admin-builder, metrics (parallel worktrees) | All screens for R1–R8, C1–C7, V1–V3, A1–A8 on LocalStore | Each role's PR passes reviewer; full loop works across tabs |
| 3. Demo controls | lead, reviewer | Simulate, reset, Playwright demo script | `pnpm e2e` passes; 5-minute run-through on a laptop |
| 4. Supabase build | lead, metrics | Migrations, RLS, Postgres functions, pg_cron jobs, SupabaseStore, web push | Contract tests pass on both stores; demo works across two phones |
| 5. Rehearsal | Dom, reviewer | Fixes from a real run with phones on the street | Dom signs off the demo URL |

Phase 1 must merge before Phase 2 starts: the role builders depend on the frozen schema, DataStore interface and rules module.

## Phase 0: repo setup (Dom)

1. Create a private GitHub repo named `wsted-demo`.
2. Commit this folder as the first commit on `main`.
3. Import the repo in Vercel; set `NEXT_PUBLIC_DATA=local` and `NEXT_PUBLIC_DEMO_MODE=true`.
4. Open Claude Code in the repo.

## Kickoff prompts

Paste one per phase into Claude Code. Each starts on a new branch and ends with a PR.

### Phase 1

```
Read CLAUDE.md and docs/. Branch phase-1-foundation. As the lead agent:
scaffold Next.js (App Router, TypeScript, Tailwind, PWA manifest), add the studio
tokens and fonts, write lib/data/DataStore.ts from docs/API.md, write lib/rules/
(config, dedupe, distance, stateMachine, sla, metrics) test-first, then LocalStore
on Dexie with BroadcastChannel sync. Hand the seed generator to the seed agent
(docs/SEED-DATA.md). Add the demo role switcher and an admin page that renders
the seeded tags on a MapLibre map. Open a PR listing what is covered and tested.
```

### Phase 2

```
Phase 1 is merged. Run the resident-builder, operator-builder and admin-builder
agents in parallel, each in its own git worktree and branch, against the merged
DataStore and rules. Match the key screen designs. The metrics agent writes
metrics() and heatmap() for LocalStore. When each finishes, run the reviewer
agent on its PR before asking me to merge.
```

### Phase 3

```
Branch phase-3-demo. Add simulate and reset demo controls (admin, NEXT_PUBLIC_DEMO_MODE only),
then write tests/e2e/demo-script.spec.ts following docs/DEMO-SCRIPT.md step by
step across four browser contexts. Run the reviewer agent, fix what it finds,
and open a PR.
```

### Phase 4

```
Branch phase-4-supabase. Write supabase/migrations: tables from the architecture
doc, PostGIS indexes, RLS per role, Postgres functions for status transitions and
25 m checks, pg_cron jobs for the overdue scan and claim expiry. Implement
SupabaseStore and make tests/data contract tests pass on both stores. Add web
push with the in-app banner fallback. Do not push to a new remote or deploy to
production without asking me first.
```

## Agents

Definitions are in `.claude/agents/`. Model and effort are set per agent.

| Agent | Model | Effort | Owns |
| --- | --- | --- | --- |
| lead | Opus | High | Schema, DataStore, rules, merges, checkpoints |
| resident-builder | Sonnet | Medium | `/r`, R1–R8 |
| operator-builder | Sonnet | Medium | `/op`, C1–C7, V1–V3 |
| admin-builder | Sonnet | Medium | `/admin`, A1–A8 |
| metrics | Opus | High | metrics() and heatmap() in both stores |
| seed | Haiku | Low | Seed generator and fixtures |
| reviewer | Opus | High | Fresh-eyes review and the demo-script run before each checkpoint |
