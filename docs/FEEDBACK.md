# Feedback to work on

Copied from the team's claude.ai doc "WSTED Demo App — Overview & Feedback" (https://claude.ai/artifact/VqNLR8eNHhRxGAP29q1gs9), which Cursor cannot read. Claude refreshes this file when Dom says "sync feedback". Mark a row done here and note it in `docs/HANDOFF.md`; Claude carries it back to the doc.

Last synced: 2026-12-09

## Bugs

| What happened | Where | Status |
| --- | --- | --- |
| On Drop-offs, the bottom bar highlights Map | Resident, `components/resident/BottomNav` | Open |
| `pnpm e2e` is a placeholder and checks nothing | Whole app | Open (Phase 3) |

## Features and scope (priority order)

| Idea | For | Priority | Notes |
| --- | --- | --- | --- |
| Simulate button: generated residents and crew act on their own during a demo | Demo | Now | `DataStore.simulate` throws not_implemented today |
| Automated run of the demo script (`docs/DEMO-SCRIPT.md`) with Playwright | Team | Now | Replace the `e2e` placeholder |
| Push notifications to crew and volunteer phones | Crew | Next | Needs a decision; see Open questions |
| Crew locations on the admin map | Admin | Next | Profiles have no location yet |
| Send a full drop-off to one named contractor | Admin | Later | Today it alerts the zone crew |
| Smoother heat map (deck.gl) | Admin | Later | |
| More Brooklyn neighborhoods | All | Later | |

## Open questions (do not decide these in code; ask Dom)

- Keep first-report approval (a phone's first 3 reports wait for an admin), or switch it off for demos?
- Who may switch to Admin on the public demo? Today anyone with the link can.
- Volunteer alerts when the app is closed (push notifications)?
- Keep the demo to Williamsburg, or add another Brooklyn neighborhood?
