# WSTED demo app: rules for Claude Code

Read this before any work in this repo. Specs: the PRD and system architecture artifacts (story IDs R1–R8, C1–C7, V1–V3, A1–A8).

## Ground rules

- Work on a branch, never on `main`. Open a PR per phase; Dom merges.
- Ask before anything leaves the machine: pushing to a new remote, deploying to production, sending push notifications to real devices.
- Ask before deleting, overwriting or renaming files you did not create in this session.
- Every PR description lists the story IDs it covers and how they were tested.

## Architecture rules

- Screens never touch storage. They call `lib/data/DataStore.ts`. The logic lives once in `lib/data/CoreStore.ts`; `LocalStore` (browser) and the shared build (server, over Postgres) must both pass the contract tests in `tests/data/` (`pnpm test:pg` for Postgres).
- All business rules live in `lib/rules/` (dedupe, distance, state machine, cleanup times, metrics) as pure functions with unit tests. Defaults come from `lib/rules/config.ts`, never hard-coded in screens.
- Tag and drop-off status changes go through `lib/rules/stateMachine.ts`. Every change writes an `events` row. Metrics read events only.
- In the shared build, phones never write to the database: they call `app/api/store`, which runs the rules (distance checks, status transitions) on the server. Tables have row level security on with no policies, so a modified client cannot skip a rule. A call only parked screens use belongs in `PARKED_METHODS` (`lib/data/wire.ts`).
- Training photos (`/admin/training`, rules in `lib/rules/training.ts`) are the team's own and stay apart from spots: table `wsted_training`, storage bucket `wsted-training`, no events. Residents' photos never go in: the terms allow them only for checking a log.
- The cleaning service is behind two switches in `lib/ui/features.ts`, both off: `CREW_MODE` (`/crew`, Settings > Crew) and `SHOW_BUILDINGS` (building labels, the building report). The server refuses their calls while they are off (`CREW_MODE_METHODS`, `BUILDING_METHODS`). Test them with `pnpm e2e:crew`.
- Raw photos never appear in public views (resident map, community counter). Strip EXIF on the client before upload.

## Rule defaults (lib/rules/config.ts)

| Rule | Default |
| --- | --- |
| Duplicate radius and window | 15 m, 24 h |
| On-site check (cleanup, drop-off) | 25 m, plus the accuracy the phone reports, up to 25 m more |
| Phone location wrong (cleanup) | Crew may carry on with an after photo; the Live log flags it |
| Overdue threshold | 360 min, per zone |
| Overdue re-alert | every 120 min until assigned |
| On-time target (zone flagged below it) | 90% cleaned within the overdue threshold |
| Volunteer claim hold | 30 min |
| Cleaned tag fade on public map | 24 h |
| New-reporter moderation | off (0): a report shows on the map right away; an admin checks each one and can reject it |
| Waste levels on the resident map | spots within 400 m (a 5-minute walk): 0 clear, 1 to 3 mostly clean, 4 to 9 watch your step, 10 or more heavy |
| Test spots | off everyone's map until an admin turns them on (Admin, More); never counted; a phone always sees its own |
| Report rate limit | 10 per hour from one phone; 60 per hour from one network address |
| Chalk numbers | 1 to 9999, counting up; one number is never on two spots still on the street |
| Training photos | plate with an 8-inch hole; a second person rates each spot without seeing the first answer; 50 of 80 spots and 12 of 20 others held back for the final score |
| Crew logging | 30 an hour for each person (Dom, Dec 29) |
| Photos | deleted after a day; the crew's after 30 days (Dom, Dec 29). The spot's log stays |
| Feedback limit | 5 comments an hour from one phone |
| Photo check: small or medium (samples build only) | small up to 8 inches at its widest (proposed, not settled) |
| Photo check: score needed before it's turned on | 9 in 10 for waste, size and cleaning each, on at least 45 held-back photos with a settled size (proposed, not settled) |
| Repeat spot for a 311 draft (samples build only) | 3 reports within 25 m in 14 days (proposed, not settled) |
| Terms | shown once per phone, again when `TERMS_VERSION` changes (`lib/rules/terms.ts`, draft until a lawyer reads it) |

## Design rules

- White and black, clean and layered (Dom, Dec 24), on resident and admin screens alike. Colors are in `app/globals.css` and `lib/ui/tokens.ts`: ground `#F4F4F6`, white cards with 28 px corners and a soft shadow, black round-ended primary buttons, grey `#5E5E63` for second lines. Yellow `#FDBD3F` appears on the cleaned mark only, never as text. No orange: what needs care says so in words, with a `!`. The parked crew screens have not been redrawn.
- Headings are large (`.display`): a black line, then a grey one. Maps fill their screen or a rounded card, and everything else floats on them. A frosted bar at the bottom (`Bar` in `components/resident/ui.tsx`) holds the main pages: Map, My spots and Feedback for residents; Spots, Feedback, Live log and Heat maps for admins. About is top right for residents, and Team sign-in is its last row.
- Admin, Spots: one spot to check at a time, real ones before tests. From 1024 px wide the map fills the window and the list is a panel on it.
- Instrument Sans for all text, with tabular figures for times and counts in tables.
- On the resident and admin maps (`lib/ui/spots.ts`): waste is a black dot that grows with the admin's size rating, a spot rated hard to clean is a white disc with a black ring and a `!`, a cleaned one is the WB monogram in black on a yellow disc (never recolour the monogram), a test is a dashed grey ring, a drop-off is a square. The key opens from the `?`.
- Touch targets at least 44 px. Text contrast WCAG AA. Status never shown by color alone.
- The full WSTED mark ("by WB" included) is approved for the app (Dom, Dec 14): it sits top left on the main screens. The app icon and browser tab icon are the same mark in white on black.

## Working style

- Small PRs, one role or one rules module at a time.
- Tests first for anything in `lib/rules/`.
- `.github/workflows/checks.yml` runs lint, types, tests and the Postgres data tests on every pull request. Merge only when it is green.
- Run `pnpm lint && pnpm test` before every commit; run `pnpm e2e` (the demo script) before every checkpoint.
- Seed data is generated, never hand-edited: change `lib/seed/` and regenerate.
- Every PR that changes what people see or do adds its line to the version marked "not live yet" at the top of `CHANGELOG.md` (New, Improved, Fixed or For admins). If there is none, start the next version there and in `package.json`. Plain words, no security details.
- The date posts the release. The last PR of a version swaps "not live yet" for the date in `CHANGELOG.md` and quotes that version's notes in its description, so Dom reads them before merging. Once Vercel has it live, `.github/workflows/release.yml` adds the GitHub release and its tag (`v1.1.0` style). Never date a version that has more PRs to come.
- Keep changes to `.github/workflows/` out of a version's own PRs and merge them after its release is posted: GitHub won't let a workflow tag a commit whose workflow files differ from main's.
