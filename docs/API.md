# DataStore API

Screens call these through `lib/data/DataStore.ts`. `LocalStore` and `SupabaseStore` implement the same interface and pass the same contract tests. Story IDs refer to the PRD.

## Types

```ts
type Role = 'resident' | 'contractor' | 'volunteer' | 'admin';
type TagStatus = 'reported' | 'open' | 'overdue' | 'assigned' | 'on_site' | 'cleaned' | 'not_cleanable' | 'rejected';
type DropoffStatus = 'available' | 'full' | 'out_of_service';
type Point = { lat: number; lng: number; accuracyM?: number };

interface Tag {
  id: string; point: Point; h3: string; zoneId: string; status: TagStatus;
  size?: 'small' | 'large'; surface?: 'sidewalk' | 'tree_pit' | 'grass' | 'curb';
  reporterId: string; assigneeId?: string; claimedUntil?: string;
  createdAt: string; assignedAt?: string; cleanedAt?: string;
  closedReason?: 'not_found' | 'inaccessible' | 'hazardous'; duplicateCount: number;
}
```

The overdue job moves Open tags past their zone threshold to `overdue`; `assignTag` accepts both `open` and `overdue`, matching the state machine in the architecture doc.

## Actions and queries

| Call | Who | Does | Errors | Stories |
| --- | --- | --- | --- | --- |
| `createTag(photo, point, size?, surface?, requestId?)` | Resident | Strips EXIF, stores photo, saves tag with H3 index and zone, writes Reported event; moves to Open unless the reporter is new. Unknown fields and values are dropped; the shared build needs a photo and also limits reports per network address. The same `requestId` (a UUID the phone makes) returns the first report instead of saving a second, so a retry is safe | `rate_limited`, `outside_area`, `bad_photo`, `conflict` | R1, R2 |
| `checkDuplicate(point)` | Resident | Active tags within 15 m from the last 24 h, as public records (no reporter, nothing awaiting moderation) | | R3 |
| `confirmDuplicate(tagId)` | Resident | Adds 1 to `duplicateCount`, once per phone and never for its own report; returns the public record, never the reporter | `bad_transition` | R3 |
| `listPublicMap(bounds)` | All | Tags and drop-offs in view; no photos, no reporter | | R4, R6 |
| `listMyReports()` | Resident | Own tags with status and time to clean | | R5 |
| `logDrop(dropoffId, point)` | Resident | 25 m check, writes a drop log | `too_far` | R6 |
| `reportFull(dropoffId)` | Resident, contractor | Drop-off to Full, alerts zone | | R6, C3 |
| `neighborhoodStats(period)` | Resident | Cleaned, cleaned by neighbors, bags dropped off | | R7 |
| `setVolunteer(on, acceptedCodeOfConduct?)` | Resident | Toggles volunteer role; turning on needs the code of conduct accepted and, in the shared build, the team passcode | `forbidden`, `passcode_required` | R8 |
| `acceptTerms(version)` | Resident | Records the version of the terms and the time on the phone's own account | `conflict` | |
| `sendFeedback({ kind, text })` | Resident | Saves a comment for the team; up to 5 an hour from one phone | `bad_feedback`, `rate_limited` | |
| `listFeedback()`, `markFeedbackDone(id, done)`, `deleteFeedback(id)` | Admin | Comments, newest first, with the phone's made-up name | `forbidden`, `passcode_required` | |
| `listTraining()`, `getTrainingPhotos(id)` | Admin | The team's training photos, newest first, and the files of one. While a second rating is due, the first rating and the measurements are left out | `forbidden`, `not_found` | |
| `addTraining({ kind, place, wet, dark, inches, pieces, marker, plain, markerPhoto, by, answer, requestId? })` | Admin | Saves photos in storage of their own (`wsted-training`), with a first rating. No place, no events, never counted. Refused on previews | `bad_training`, `bad_photo`, `not_implemented` | |
| `rateTraining(id, by, answer)`, `settleTraining(id, answer)` | Admin | A second, blind rating from someone else; then one agreed answer if the two differ | `same_rater`, `conflict`, `bad_training` | |
| `splitTraining()`, `deleteTraining(id)` | Admin | Puts settled photos in the tuning or final set at random, for good; deletes a spot with its files | `forbidden`, `not_found` | |
| `setShift(on)` | Contractor | Toggles `onShift` | | C1 |
| `listQueue()` | Contractor, volunteer | Assigned first, then open in zone (contractor) or radius (volunteer), by age then distance | | C2, V1 |
| `assignTag(tagId, userId)` | Admin, contractor (self) | Open or Overdue to Assigned | `bad_transition` | A2, C4 |
| `claimTag(tagId)` | Volunteer | Assigned for 30 min, then released | `already_claimed` | V2 |
| `releaseTag(tagId)` | Assignee, admin | Hands a tag back: Assigned to Open | `forbidden` | C4, V2 |
| `arrive(tagId, point, { locationWrong? })` | Contractor, volunteer | Assigned to On site if within 25 m, allowing for the fix's accuracy up to 25 m. `locationWrong` skips the distance, flags the tag and makes the after photo required | `too_far` | C5 |
| `confirmClean(tagId, photo, point)` | Contractor, volunteer | 25 m check on the photo point, stores after photo, On site to Cleaned | `too_far`, `bad_transition` | C5, V2 |
| `closeNotCleanable(tagId, reason, note?)` | Contractor | To Not cleanable | | C6 |
| `serviceDropoff(id, photo, bags, point)` | Contractor | 25 m check, Full to Available, writes service log | `too_far` | C7 |
| `markNotificationsRead(ids?)` | Signed-in user | Sets `readAt` on the user's notifications | | C3 |
| `getTag(tagId)` | Admin, assignee, reporter, crew | Full tag record | `forbidden` | C4, A2 |
| `listPhotos({ tagId \| dropoffId })` | Admin, crew | Before, after and service photos; never for public views | `forbidden` | A5, C4, C5 |
| `moderate(tagId, decision, reason?, rating?)` | Admin | Reported to Open or Rejected. Approve can save `{ size, cleaning }`: small, medium or large, and easy, tricky or hard | | A5 |
| `markTest(tagId, test)` | Admin | Marks a spot as a test, or as real again | `bad_transition`, `forbidden` | |
| `markCleaned(tagId, after?)` | Admin | Any spot on the street to Cleaned, with an optional after photo `{ photo, point? }` | `bad_transition`, `bad_photo`, `forbidden` | |
| `labelSpot(tagId, { spotNumber?, buildingId? })` | Admin | The chalk number and the building on a spot; null clears one. Never sent to residents | `number_taken`, `bad_label`, `not_found` | |
| `listBuildings()`, `saveBuilding({ id?, name })` | Admin, while `SHOW_BUILDINGS` is on | The buildings the team cleans for | `conflict`, `bad_label` | |
| `getBuildingReport(buildingId, period)` | Admin, while `SHOW_BUILDINGS` is on | One building in one New York month (`2027-01`) or week (its Monday, `2027-01-04`), from events. Real spots only | `not_found` | |
| `enterCrewCode(code)`, `getCrewMember()`, `leaveCrew()` | All, while `CREW_MODE` is on | A crew member's own sign-in on this phone | `passcode_wrong`, `rate_limited` | C4 |
| `getCrewNumber()` | Crew | The next chalk number, held for this person until used | `forbidden` | C4 |
| `logSpot({ photo, point, spotNumber, requestId?, test? })` | Crew | A spot that needs no approval: Reported, then Open. Up to 30 an hour for each person. The same `requestId` returns the first | `number_taken`, `outside_area`, `bad_photo`, `rate_limited` | C4 |
| `listCrewSpots()`, `cleanSpot(tagId, { photo, point, spotNumber?, locationWrong? })` | Crew | Every spot on the street; 25 m check, after photo, to Cleaned. A resident's spot gets its number here | `too_far`, `bad_transition`, `number_taken` | C5 |
| `closeSpot(tagId, reason)` | Crew | To Not cleanable: gone, or out of reach | `bad_transition` | C6 |
| `listCrew()`, `addCrew(name)`, `renewCrewCode(id)`, `removeCrew(id)` | Admin, while `CREW_MODE` is on | Who is on the crew. A code is shown once; only its hash is kept | `conflict`, `bad_label`, `not_found` | |
| `checkPhoto(tagId)` | Admin | Suggests a rating from the report's photo and flags a person or a license plate. Saves nothing; null when no check is set up, there is no photo or the answer is unusable. Samples build only | `forbidden` | |
| `getCityFacts(tagId)` | Admin | What a 311 draft starts from: when the same place (25 m) was reported in the last 14 days, and a guess at the address. Samples build only | `forbidden` | |
| `saveCityRequest(tagId, { kind, number? } \| null)` | Admin | Notes that an admin filed the spot on 311 by hand, or takes that back. Sends nothing. Refused for a test, except in the samples build. Residents and crew never see it | `bad_city_request`, `bad_transition`, `forbidden` | |
| `getTestSpots()`, `setTestSpots(shown)` | Admin | The switch for test spots on everyone's map, and how many there are | `forbidden`, `passcode_required` | |
| `upsertZone(zone)` | Admin | Polygon and overdue minutes | | A6 |
| `upsertDropoff(dropoff)` | Admin | Add or move; never changes status | | A7 |
| `setDropoffStatus(id, status)` | Admin | Status change through the state machine (out of service and back) | `bad_transition` | A7 |
| `metrics(period, { zoneId? })` | Admin | The PRD metric set, optionally for one zone. Real reports only: tests and samples are left out; days are New York days | | A4 |
| `heatmap(layer, period)` | Admin | Rows of `{ h3, value }` for volume, cleanups or median time, real reports only | | A3 |
| `heatmapReport(layer, period)` | Admin | All the Heat maps page shows (cells, metrics, metrics per zone) from one read of the history | | A3, A4 |
| `exportCsv(range)` | Admin | Tags and drop-off logs | | A8 |
| `subscribe(channel, handler)` | All | Live updates; returns an unsubscribe function | | All |
| `runOverdueScan()`, `runClaimExpiry()` | Jobs | Overdue moves and re-alerts; releases expired claims. The admin tab runs them in the browser build; in the shared build `vercel.json` calls `GET /api/jobs` every 15 minutes with `CRON_SECRET`, which also deletes photos older than a day (the crew's after 30 days). If that has not run for 25 minutes, app traffic runs it | | C3, V2 |
| `whoami()`, `signInAs(id)`, `signOut()` | All | Demo session; magic links in Supabase | | Demo |
| `teamAccess()`, `unlockTeam(passcode)`, `lockTeam()` | All | Whether this phone may act as crew or admin; enter or forget the team passcode. Always `open` in the browser build | `passcode_wrong`, `rate_limited`, `passcode_required` | Demo |
| `simulate(on)`, `resetDemo()` | Admin, demo mode | Demo controls; reset is allowed on an empty database or for an admin | | Demo |

## Team passcode (shared build)

`app/api/store` checks every call. Methods in `PUBLIC_METHODS` (`lib/data/wire.ts`) are open to any phone; all others answer `passcode_required` until the phone has entered the team passcode, before the database is touched. A new method is closed until it is added to that list. The passcode is `WSTED_TEAM_PASSCODE` on the server; if it is not set, nobody gets in. A correct passcode sets a signed cookie for that phone, valid for 4 hours or until the passcode changes. Ten wrong tries from one network address in 15 minutes pause further tries. Role checks in `CoreStore` still apply on top.

While the crew side is parked (`NEXT_PUBLIC_SHOW_CREW` not `true`), the calls in `PARKED_METHODS` answer `forbidden` to everyone, and the passcode opens the admin account only. The admin account does not depend on demo mode.

## Crew sign-in (shared build)

Each crew member has a code of their own. `enterCrewCode` checks it on the server and sets a signed cookie for that phone, valid for 30 days or until an admin removes the person or makes a new code. It opens `CREW_METHODS` only, never an admin call. Wrong tries are limited like the team passcode's.

## Photo check and 311 draft (samples build only)

`pnpm dev:samples` adds both to the admin Spots page with made-up spots (`lib/seed/photoSamples.ts`) and saved answers. `PHOTO_CHECK_SAMPLES` needs the browser-only build, and `app/api/store` refuses the three calls to everyone (`SAMPLE_ONLY_METHODS`), so neither can appear on the live app or a preview.

A checker plugs into `CoreStore` as `photoChecker`. It may answer in any shape: `readCheck` (`lib/rules/photoCheck.ts`) keeps only known values and turns the rest into "can't tell". The line between small and medium is `RULES.oneGrabInches`, a proposal. The 311 words are fixed sentences filled from what the admin confirmed (`lib/rules/cityRequest.ts`), never from the photo check. A real checker also needs a limit on paid calls and a saved answer per photo, because `checkPhoto` runs each time a spot comes up.

**Crew photos** (`/admin/chalk`, same switch) shows where a photo's chalk disagrees with the tap: a clean without a tick, waste still there, another number (`lib/rules/chalkCheck.ts`). The tap stays the record. "Can't tell" and poor photos are never flagged. The pictures are drawings and nothing is saved.

**Before a photo check is turned on**, score it on training photos it was never tuned on: `pnpm score:photos answers.csv checks.json`, with `answers.csv` from the final set's download and `checks.json` holding what the check said for each id. It has to reach `RULES.photoCheckPass` (9 in 10, proposed) on waste, size and cleaning each. No AI service is called.

## Events

Every status change writes one row: `{ subject: 'tag' | 'dropoff', subjectId, actorId, from, to, at, meta }`. Metrics and heat maps read events, so any number on the dashboard can be traced back to the tags behind it.

## Errors

Calls throw `DataError` (its `name` is `WstedDataError`, so Dexie does not mistake it for its own error) with a `code` from the table above. Screens show a plain message for each code; `too_far` shows the distance and offers retry.
