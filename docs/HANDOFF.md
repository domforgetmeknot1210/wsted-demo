# Hand-off: where the WSTED demo app stands

Shared note for Claude and Cursor. Read it first; update "Last sessions" when you stop.

## Now

- **Live:** https://wsted-demo.vercel.app (main). Shared Supabase database: reports from any phone, live updates, photos kept 1 day.
- **Phases done:** 0 setup, 1 data layer and rules, 2 resident, crew and admin screens, 4 shared database and Live log.
- **Next:** The five upkeep branches of 2026-12-24 (see Last sessions), merged in order. Older open items are in `docs/FEEDBACK.md`.
- **Team feedback doc (claude.ai):** https://claude.ai/artifact/VqNLR8eNHhRxGAP29q1gs9. Cursor works from the copy in `docs/FEEDBACK.md`.

## Run it

```bash
pnpm install
cp .env.example .env.local    # NEXT_PUBLIC_DATA=local: everything stays in this browser, no database needed
pnpm dev                      # http://localhost:3000, role menu top right
pnpm lint && pnpm typecheck && pnpm test
pnpm e2e:crew                 # the cleaning service, with its switches on
pnpm e2e:weak                 # weak signal and failing photo storage; needs WSTED_TEST_PG_URL, and resets that database
pnpm e2e                      # plays docs/DEMO-SCRIPT.md in a browser, on this computer only
```

Use the browser-only build (`NEXT_PUBLIC_DATA=local`) for day-to-day work. The shared database is the live demo's, and previews use it too, so never run tests against a preview or the live app. Preview builds never change the database schema; only production deploys run `supabase/migrations/`. Local Postgres tests (`pnpm test:pg`) need Docker and `npx supabase start`; see `docs/SETUP.md`.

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
| 2026-12-24 | Claude | claude/security-6-live-channel | Live updates move to a private channel that only the server sends on. One new policy on Supabase's `realtime.messages` (migration `20261224000001_live_channel.sql`, applied by the production build) | After it is live, turn off **Allow public access to channels** in Supabase (docs/SETUP.md). Not tested against a real Supabase Realtime |
| 2026-12-24 | Claude | claude/project-thread-2ep98u, second commit | Admin screens in the same white and black look: a bar for Spots, Feedback, Live log and Heat maps, with Settings, test spots and Lock this phone under More. To check shows one spot at a time with Skip, and puts real spots before tests (`adminLists`). On a large screen the map fills the window. The admin map draws the same marks as the resident map. The palette now sits in one place for the whole app | Not tested: a real iPhone. The parked crew screens take the new colors but were not redrawn |
| 2026-12-24 | Claude | claude/project-thread-2ep98u (on top of claude/project-thread-vl78sm) | Resident screens in white and black (direction B): the map fills the screen under a large heading, a tapped mark opens a card, the key opens from the `?`, and a bar at the bottom holds Map, My spots and Feedback. My spots counts what is on the street and cleaned. Feedback topics are a list. About is a page of its own (`components/resident/About.tsx`) that shares its words with the intro, and Team sign-in moved there from the map. No rule, store or database change | Not tested: a real iPhone |
| 2026-12-24 | Claude | claude/project-thread-vl78sm (on top of claude/security-5-upkeep) | Bug fixes: a lost connection has its own message and one retry, and `requestId` keeps a retried report to one spot; heat maps, zone numbers, hot spots and the Live log's counts leave out tests and samples, and rejected reports are not counted as real; hot spot days are New York days; phones catch up after 30 seconds in the background or a dropped live connection; the browser-only build loads its sample data on the first visit. `docs/DEMO-SCRIPT.md` and `tests/e2e/` play the resident and admin flow; what screens call their buttons is in `tests/e2e/browser.ts` | The old crew steps are gone from the browser tests; the unit tests for crew stay. Three sample spots still wait under To check. Not tested: a real iPhone, a real lost signal on the live app |
| 2026-12-24 | Claude | claude/project-thread-8ybhk8, then claude/security-2-photos, -3-hidden-features, -4-read-less, -5-upkeep (each on top of the one before) | Reports are checked on the server (`lib/rules/report.ts`) and limited per network address as well as per phone; photos go on time even without a record; the server refuses crew and drop-off calls while that side is parked (`PARKED_METHODS` in `lib/data/wire.ts`); admin works without demo mode and a phone stays unlocked for 4 hours; screens read only the rows they show and group reloads (`lib/ui/liveReload.ts`); Next.js 16.5.3; checks run on every pull request (`.github/workflows/checks.yml`). No change to the database structure | Not tested: a real iPhone, live Supabase photo storage. `pnpm e2e` still plays the old flow. The new terms version asks each phone to agree once more |
| 2026-12-22 | Claude | claude/map-levels-ratings-tests (on top of claude/intro-terms-feedback) | Dom's map changes: the key says Drop-off; a cleaned spot is the black WB monogram on yellow; a card on the map says how much waste is within a 5-minute walk (levels in `lib/rules/config.ts`); admins rate size and cleaning while checking, which sets the dot size and Steer clear and joins the CSV; a Show test spots switch under More. A spot counts as a test when it is a sample, when it was sent from a preview or the demo location, or when an admin says so (`lib/rules/spots.ts`). The switch lives in a new table, `wsted_settings` (migration `20261223000001_settings.sql`, safe to run twice); without the table it reads as off. Reset demo is off the menu | Heat maps and the Live log still count samples and tests. Ratings can't be changed after Approve. `pnpm e2e` still plays the old flow and presses Reset demo. Not tested: a real iPhone, a real browser |
| 2026-12-22 | Claude | claude/intro-terms-feedback (on top of claude/simple-resident-admin) | The intro page after Enter (version A; Dom's edits the same night: who it's for, three steps, four things it won't do), draft terms with a box to tick, a Feedback form and its admin list, and a link to the studio's site. `components/resident/TermsGate.tsx` holds every resident screen back until this phone agrees; the version and time are kept on the phone and on its account. Feedback goes in a new table, `wsted_feedback` (migration `20261222000001_feedback.sql`) | **Previews share the live database and don't run migrations, so sending feedback fails there until the table exists.** A lawyer reads the terms before a public launch. `pnpm e2e` needs a step that agrees to the terms. No way yet to remove one person's logs from the app. `pnpm test:pg` passes on a plain Postgres 16. Not tested: a real iPhone, a real browser |
| 2026-12-22 | Claude | claude/simple-resident-admin (on top of claude/opening-screen) | Two people only: residents and admins. Enter opens the resident map; Log waste is one photo, the map and Send, then Log another; the map moves and marks can be tapped; no tab bar. Admin is the lock top right plus the passcode, with two lists: To check (Approve or Reject) and On the street (Still there or Cleaned up). Reports show right away until an admin rejects them. Drop-offs on the resident map are eight dog parks listed in `lib/geo/dogParks.ts`; the drop-offs table is untouched. Crew, volunteer, dispatch and bag logging are parked, not removed: `NEXT_PUBLIC_SHOW_CREW=true` brings them back (`lib/ui/features.ts`). Size and surface are no longer asked. Tags gain two optional fields, `checkedAt` and `stillThereAt`; no schema change | Not tested: a real iPhone, `pnpm test:pg`, `pnpm e2e`. **`tests/e2e/` and `docs/DEMO-SCRIPT.md` still play the old flow and need rewriting.** Stories and PRD need the same update. No source shows bins at the dog parks: check before going live. The report area is all of Williamsburg and Greenpoint (`SERVICE_AREA` in `lib/geo/neighborhood.ts`, drawn by hand from Community Board 1's own description, about a block loose). Greenpoint's zone comes from the code, so the shared zones table is untouched; the live app's old code lists a Greenpoint report under its id, "greenpoint" |
| 2026-12-22 | Claude | claude/back-to-back-reports (on top of claude/ux-top-five) | Reports back to back: a Report another button; each report and each photo finds its own location; after 5 seconds without one (or on Send) the map and a retry appear; the search starts again when the page comes back from the camera; the confirmation no longer moves to the map after 7 seconds; leaving Report waste clears an unsent photo and pin. The limit stays at 10 an hour. Tests run the real screen in jsdom (new dev package) | Not tested: a real iPhone, and `pnpm e2e` (no browser where this was built) |
| 2026-12-22 | Claude | claude/ux-top-five (on top of claude/stage-1-security; merge that first) | Five fixes from the UX review: photo note says who sees it and that it goes after a day; Reset demo asks first; a failed admin load says so and offers Try again; the on-site check allows for the phone's reported accuracy (up to 25 m) and crew can carry on when the location is wrong, with an after photo and a "Check location" flag in the Live log; the map key is drawn like the map and sits below it | Also: the role menu waits until it can act, and the demo test no longer fails at random. Not tested: real phones outdoors, the shared build on a real database (`pnpm test:pg`, `pnpm e2e:shared`). The PRD still says a plain 25 m for C5 |
| 2026-12-21 | Claude | claude/stage-1-security | Stage 1 security: `wsted_migrations` locked (F2); team passcode for crew, volunteer and admin, checked on the server (F1); jobs on a schedule through `/api/jobs` (F8); 12 px label and install icons (F16, F15); Playwright demo run and security headers (F17, F7). Also fixed: Report waste reopening on the old confirmation; confirming a duplicate no longer returns the reporter's id | Dom sets `WSTED_TEAM_PASSCODE` and `CRON_SECRET` in Vercel **before** merging. Not tested: real phones, a real scheduled run, live Supabase photo storage. Volunteering needs the passcode until sign-ins (F3). Demo data: hot spots vary by the minute. A photo whose report fails to save after upload has no record, so the clean-up never finds the file |
| 2026-12-09 | Claude | main | Phase 4 merged; hand-off files added (this note, `.cursor/rules/wsted.mdc`, `docs/FEEDBACK.md`); preview builds no longer run migrations | Phase 3 next |
| 2026-12-08 | Claude | phase-4-supabase | Shared database, Live log, iPhone photo fix, clearer report confirmation | First-report approval: keep or switch off for demos (Dom) |
