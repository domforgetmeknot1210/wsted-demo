# Hand-off: where the WSTED demo app stands

Shared note for Claude and Cursor. Read it first; update "Last sessions" when you stop.

## Now

- **Live:** https://wsted-demo.vercel.app (main). Shared Supabase database: reports from any phone, live updates, photos kept 1 day.
- **Phases done:** 0 setup, 1 data layer and rules, 2 resident, crew and admin screens, 4 shared database and Live log.
- **Next:** Phase 3, the Simulate button and an automated run of `docs/DEMO-SCRIPT.md`. Then Phase 5, rehearsal. Open items are in `docs/FEEDBACK.md`.
- **Team feedback doc (claude.ai):** https://claude.ai/artifact/VqNLR8eNHhRxGAP29q1gs9. Cursor works from the copy in `docs/FEEDBACK.md`.

## Run it

```bash
pnpm install
cp .env.example .env.local    # NEXT_PUBLIC_DATA=local: everything stays in this browser, no database needed
pnpm dev                      # http://localhost:3000, role menu top right
pnpm lint && pnpm typecheck && pnpm test
```

Use the browser-only build (`NEXT_PUBLIC_DATA=local`) for day-to-day work. The shared database is the live demo's. Test against it by pushing a branch: Vercel builds a preview that uses it. Preview builds never change the database schema; only production deploys run `supabase/migrations/`. Local Postgres tests (`pnpm test:pg`) need Docker and `npx supabase start`; see `docs/SETUP.md`.

## Map of the code

| Area | Where |
| --- | --- |
| Rules (dedupe, distance, status changes, cleanup times, metrics) | `lib/rules/` (defaults in `config.ts`) |
| Data: one interface, one implementation of the logic | `lib/data/DataStore.ts`, `lib/data/CoreStore.ts` |
| Browser build / shared build | `lib/data/LocalStore.ts` / `lib/data/RemoteStore.ts` → `app/api/store` → `lib/server/` |
| Screens | `app/(resident)/r`, `app/(operator)/op`, `app/(admin)/admin` + `components/<role>/` |
| Shared words, map and demo helpers | `lib/ui/status.ts`, `lib/ui/map.ts`, `lib/ui/demo.ts` |
| Demo data (generated, never hand-edited) | `lib/seed/` |
| Specs | PRD and stories: `docs/STORIES.md`; API: `docs/API.md`; demo script: `docs/DEMO-SCRIPT.md` |

## How work moves between Claude and Cursor

1. Each change gets a branch (`cursor/<name>` or `claude/<name>`) and a pull request. Dom merges.
2. Whoever stops adds an entry below: date, tool, branch, what changed, what is left or unsure.
3. Feedback lives in the claude.ai doc. Claude copies open rows into `docs/FEEDBACK.md` ("sync feedback") and carries finished rows back.
4. Changes to the PRD, stories or rules defaults go through Claude, which also updates the specs and the studio vault (`Agent/01_Projects/WSTED-App/`).

## Last sessions

| Date | Tool | Branch | What changed | Left / unsure |
| --- | --- | --- | --- | --- |
| 2026-12-09 | Claude | main | Phase 4 merged; hand-off files added (this note, `.cursor/rules/wsted.mdc`, `docs/FEEDBACK.md`); preview builds no longer run migrations | Phase 3 next |
| 2026-12-08 | Claude | phase-4-supabase | Shared database, Live log, iPhone photo fix, clearer report confirmation | First-report approval: keep or switch off for demos (Dom) |
