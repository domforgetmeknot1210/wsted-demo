# Feedback to work on

Copied from the team's claude.ai doc "WSTED Demo App — Overview & Feedback" (https://claude.ai/artifact/VqNLR8eNHhRxGAP29q1gs9), which Cursor cannot read. Claude refreshes this file when Dom says "sync feedback". Mark a row done here and note it in `docs/HANDOFF.md`; Claude carries it back to the doc.

Last synced: 2026-12-09

## Bugs

| What happened | Where | Status |
| --- | --- | --- |
| On Drop-offs, the bottom bar highlights Map | Resident, `components/resident/BottomNav` | Open |
| `pnpm e2e` is a placeholder and checks nothing | Whole app | Done, waiting for merge (`claude/stage-1-security`) |
| After sending a report, Report waste opens on the old confirmation and jumps back to the map | Resident, `/r/report` | Done, waiting for merge (`claude/stage-1-security`) |
| A second report right after the first gets stuck on “Finding you…” with no map to tap (Dom, Dec 22) | Resident, `/r/report` | Done, waiting for merge (`claude/back-to-back-reports`) |
| Photo note, Reset demo, failed admin load, wrong GPS on a job, map key (UX review, top five) | Resident, crew, admin | Done, waiting for merge (`claude/ux-top-five`) |
| Repeat hot spots after Reset demo vary from 0 to 7 with the minute; the demo script promises two | Demo data, `lib/seed/` | Closed: sample data no longer counts in hot spots, and the script no longer promises any |
| A lost signal says "not available in this build" and never retries; tests count in heat maps and the Live log; stale screens after the phone sleeps | Resident, admin | Done, waiting for merge (`claude/project-thread-vl78sm`) |

## Features and scope (priority order)

| Idea | For | Priority | Notes |
| --- | --- | --- | --- |
| Simulate button: generated residents and crew act on their own during a demo | Demo | Now | `DataStore.simulate` throws not_implemented today |
| Automated run of the demo script (`docs/DEMO-SCRIPT.md`) with Playwright | Team | Done, waiting for merge | `pnpm e2e` |
| Push notifications to crew and volunteer phones | Crew | Next | Needs a decision; see Open questions |
| Crew locations on the admin map | Admin | Next | Profiles have no location yet |
| Send a full drop-off to one named contractor | Admin | Later | Today it alerts the zone crew |
| Smoother heat map (deck.gl) | Admin | Later | |
| More Brooklyn neighborhoods | All | Later | |

## Open questions (do not decide these in code; ask Dom)

- Keep first-report approval (a phone's first 3 reports wait for an admin), or switch it off for demos?
- Who may switch to Admin on the public demo? Answered (Dom, Dec 21): anyone with the team passcode.
- Should neighbors be able to volunteer without the team passcode? Closed for now, because a volunteer sees report photos and can close jobs. Decide with the sign-in design (F3).
- Volunteer alerts when the app is closed (push notifications)?
- Keep the demo to Williamsburg, or add another Brooklyn neighborhood?
