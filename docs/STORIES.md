# User stories and acceptance criteria

From the PRD. IDs carry into code, tests and PR descriptions. Rule values come from `lib/rules/config.ts`.

## Resident (`/r`, phone)

| ID | As a resident I can | Acceptance criteria |
| --- | --- | --- |
| R1 | Report waste with a photo | Camera opens in one tap; GPS and time captured; if GPS is denied I drop a pin; submit works on a weak connection and retries |
| R2 | Add size and surface | Optional one-tap chips: small, large; sidewalk, grass, tree pit, curb |
| R3 | Be told it is a duplicate | If an active tag exists within 15 m from the last 24 h, I see it and can confirm "same one" instead of creating a new tag |
| R4 | See the map without seeing waste | Active tags show as the pulsing WSTED mark, growing with age; cleaned tags fade over 24 h; raw photos never appear |
| R5 | Track my reports | My reports list shows Reported (in review), Open, Assigned, Cleaned, Not cleanable; I get an in-app update when one is cleaned, with the time it took |
| R6 | Use a drop-off | Map shows drop-offs with status; I can log a drop when within 25 m; I can report a drop-off as full |
| R7 | See neighborhood progress | Counter shows tags cleaned this week, cleaned by a neighbor, bags left at drop-offs; no individual ranking |
| R8 | Become a volunteer | Toggle in profile, with a short code of conduct to accept |

## Contractor (`/op`, phone)

| ID | As a contractor I can | Acceptance criteria |
| --- | --- | --- |
| C1 | Start and end a shift | Shift toggle; only on-shift contractors receive dispatches and alerts |
| C2 | See my queue | Assigned jobs first, then open tags in my zone, sorted by age then distance; drop-off jobs mixed in |
| C3 | Get alerts | New tag in my zone, tag dispatched to me, tag overdue (past 6 h by default), drop-off reported full |
| C4 | Accept and navigate | Accept moves the tag to Assigned; one tap opens Apple or Google Maps |
| C5 | Confirm a cleanup | Take an after photo; app checks I am within 25 m of the tag, allowing for my phone's accuracy; if my location is wrong I can say so and carry on, flagged for an admin; tag moves to Cleaned with my name and time |
| C6 | Close a tag I can't clean | Reasons: not found, inaccessible, hazardous; adds a note; tag moves to Not cleanable |
| C7 | Service a drop-off | Confirm emptied with a photo and bag count; status returns to Available |

## Volunteer (`/op`, phone)

| ID | As a volunteer I can | Acceptance criteria |
| --- | --- | --- |
| V1 | See open tags near me | List and map within my radius; no dispatches, no overdue alerts |
| V2 | Claim and clean | Claim holds a tag for 30 minutes, then releases; confirm uses the same photo and 25 m check as C5 |
| V3 | Opt in to nearby alerts | Optional alert for a new tag within my radius, off by default |

## Admin (`/admin`, desktop)

| ID | As an admin I can | Acceptance criteria |
| --- | --- | --- |
| A1 | See everything live | Map of tags by status and age, drop-offs by status, on-shift contractors |
| A2 | Dispatch | Assign a tag, a lasso of tags or a drop-off to a contractor; auto-assign by zone toggle |
| A3 | Read heat maps | Hex grid with three layers: report volume, cleanup frequency, median time to clean; filter by day, week, two weeks |
| A4 | Read metrics | Dashboard of the PRD metrics, with contractor and volunteer split, per zone |
| A5 | Moderate | Review new-reporter photos; approve, or reject as spam or duplicate |
| A6 | Set zones and cleanup times | Set the overdue threshold per zone (default 6 h); drawing zones is out of scope for the demo |
| A7 | Manage drop-offs | Add, move, take out of service and back; see service history and bags collected |
| A8 | Export | CSV of tags and drop-off logs for a date range |

## Design references

The approved key screens live in the studio's Design artifact. Local copies of the artboards (HTML, open in a browser or read as source) are at `/home/claude/wsted-screens/project/`:

| Screen | File |
| --- | --- |
| Resident map | `Main.dc.html` |
| Resident report | `ResidentReport.dc.html` |
| Resident drop-off | `ResidentDropoff.dc.html` |
| Contractor queue | `OperatorQueue.dc.html` |
| Contractor confirm cleanup | `OperatorJob.dc.html` |
| Volunteer nearby | `VolunteerNearby.dc.html` |
| Admin live map and dispatch | `AdminDashboard.dc.html` |
| Admin heat maps and metrics | `AdminHeatmap.dc.html` |

Match their layout, hierarchy and copy voice: direct, a little dry, neighborly, no guilt framing, no "great job!". Numbers in [brackets] there are placeholders; real values come from the DataStore.
