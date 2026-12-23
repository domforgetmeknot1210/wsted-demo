# Five-minute demo script

Runs the same on one laptop (four tabs) or across phones and a laptop. The Playwright test `tests/e2e/demo-script.spec.ts` follows these steps exactly, so if the test passes, the demo works.

**Before you start:** on the live app, pick Admin and enter the team passcode (once per phone or laptop, lasts 12 hours). Then in the admin view, press **Reset demo** and confirm. Simulate off for steps 1 to 7; turn it on at the end if there are questions. Away from Williamsburg, use **Use demo location** on the resident and crew screens: it places the resident inside the demo contractor's zone and the crew within a few metres of the job.

| # | Who | Do | Viewer sees | Stories |
| --- | --- | --- | --- | --- |
| 1 | Admin | Open Live, then Heat maps, last 7 days | Two weeks of Williamsburg; South Side below the 90% on-time target; two repeat hot spots | A1, A3, A4 |
| 2 | Resident | Tap **Report waste**, take a photo, pick Large and Sidewalk, send | A pulsing WSTED mark lands on the map; the photo is never shown | R1, R2, R4 |
| 3 | Resident | Report the same spot again | "Already reported nearby" card; tap **Same one** | R3 |
| 4 | Contractor | Already on shift (check the toggle); alert arrives; **Accept**; **Navigate** | Tag moves to the top of the queue as Assigned; admin map updates | C1–C4, A1 |
| 5 | Contractor | **Arrived**, take the after photo, **Confirm cleaned** | On-site check passes (within 25 m); tag turns Cleaned | C5 |
| 6 | Resident | Open **My reports** | "Cleaned" with the time from report to clean | R5 |
| 7 | Volunteer | Open **Nearby**; **Claim for 30 min**; clean and confirm | Same after-photo check; counts as cleaned by a neighbor | V1, V2, R7 |
| 8 | Resident | At a drop-off: **Log a drop**, then **Report it full** | Bag count goes up; drop-off turns Full; contractor gets a drop-off alert | R6, C3 |
| 9 | Contractor | Service the drop-off: photo and bag count | Drop-off back to Available | C7 |
| 10 | Admin | Back to Live and Heat maps; **Export CSV** for the week | Counts and heat map include today's tags; CSV downloads | A3, A4, A8 |

## If something goes wrong

| Problem | Fix |
| --- | --- |
| Phone shows the sign-in page | Open the magic link again on that phone |
| No alert on iPhone | Check the app was added to the home screen; the in-app banner still shows |
| GPS check fails indoors | Admin can override with a note, or use the browser build with a set location |
| Demo URL won't load | Supabase project paused: open its dashboard, wait a minute, retry, or switch to the browser build on one laptop |
| Data looks wrong | Press **Reset demo** |
