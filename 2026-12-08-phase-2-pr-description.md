# Phase 2: role screens (resident, crew, admin)

Branch `phase-2-roles` into `main`. Builds on Phase 1 (`phase-1-foundation`), so merge that first.

## Stories covered

- Resident: R1–R8
- Contractor: C1–C7
- Volunteer: V1–V3. V3 alerts only show while the app is open.
- Admin: A1–A8, with these partial:
  - A1: the crew shows as a list, not as map markers.
  - A2: "Mark full" alerts the zone crew, but can't send to one named contractor.

## How it was tested

- `pnpm lint`, `pnpm typecheck` and `pnpm build` are clean, and `pnpm test` passes 209 tests:
  - rules
  - the DataStore contract, including two-tab races
  - seed, including the demo spot across three seed times
  - each role's helpers and story checks
- Two independent code reviews. The first found one blocker and about 15 should-fixes. The second found one blocker (step 8 opened on a full drop-off). All are fixed except the items under "Known gaps".
- I walked the demo script on the Vercel preview in Chrome:
  1. Admin reset.
  2. Resident reports with the demo location; the open count goes from 13 to 14.
  3. The contractor sees the tag, with its photo.
  4. Accept, then Arrived (the on-site check passed at 6 m).
  5. After photo, then Confirm cleaned.
  6. The resident's My reports shows "Cleaned", with a banner.
  7. The drop-offs page opens on an available drop-off.
  8. The heat maps render.

  The one bug this walk turned up (a cleaned job hid its after photo) is fixed in 691066d.

## Interface change

`DataStore.moderate(tagId, decision, reason?)` now takes an optional reason, `'spam' | 'duplicate'`, which is stored in the event meta.

## Known gaps (need a decision)

- **SLA flag:** every zone shows "SLA missed", because any overdue tag trips it. A 90% "SLA met" target would flag only South Side, which is the demo story.
- **V3:** for alerts while the app is closed, the store needs a volunteer notification type.
- **Crew markers** need a last-known location on profiles.
- **Heat map:** it uses MapLibre and h3 instead of deck.gl.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_019ugfy3eV9zqR8Bm4DQbHtX
