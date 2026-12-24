# Five-minute demo script

A resident and an admin, side by side: two tabs on one laptop, or a phone and a laptop. The Playwright test `tests/e2e/demo-script.spec.ts` follows these steps, so if the test passes, the demo works.

**Before you start:** rehearse on the browser-only build (`pnpm dev` with `NEXT_PUBLIC_DATA=local`). It loads its sample data by itself, asks for no passcode, and nothing leaves the laptop. In a new browser window the intro and the terms show again.

**On the live app everything you log is real:** it goes on the public map and into the counts. Have the admin passcode ready (a phone stays open for 4 hours). To practise there, use **Use demo location** under Admin, More, where that control is on: a spot logged from it is a test, only that phone sees it, and it is never counted. Outside Williamsburg and Greenpoint, tap the map to place the pin.

| # | Who | Do | Viewer sees | Stories |
| --- | --- | --- | --- | --- |
| 1 | Resident | **Enter**, tick the terms, **Continue** | The map, and "All clear" | R4 |
| 2 | Resident | **Log waste**, take a photo, wait for "Place found", **Send** | "Spot logged" | R1 |
| 3 | Resident | **Log another** at the same spot, tap **Same one**, **Back to the map** | "Already reported nearby", then "Counted". The map says 1 spot nearby, not 2, and never shows the photo | R3, R4 |
| 4 | Resident | Open **My spots** | The spot, marked Open | R5 |
| 5 | Admin | Open **About**, then **Team sign-in** at the bottom (passcode on the live app). In **To check**, pick **Large** and **Hard**, then **Approve** | The photo; the spot leaves the list; My spots now says Large | A5 |
| 6 | Admin | **On the street**, then **Still there** | "Still there just now", on the resident's screen too | A1, R5 |
| 7 | Admin | **Cleaned up** | The resident gets "One of your spots was cleaned"; the map is clear again | A1, R5 |
| 8 | Both | Resident: open the **?** on the map. Admin: **More**, turn **Show test spots** on, then off | Dashed grey rings on every map, and a line for them in the key; the count does not move | A1, R4 |
| 9 | Both | Resident: **Feedback**, write one, **Send**. Admin: **More**, **Feedback**, **Mark done** | The comment arrives on the admin side | |
| 10 | Admin | **More**, **Live log**; then **Heat maps** and **Export CSV** | 1 real report, 1 cleaned; one cell on the heat map; the CSV lists the spot with its rating | A1, A3, A4, A8 |

Crew, volunteer and drop-off screens are parked (`NEXT_PUBLIC_SHOW_CREW`), so they are not in the demo.

## If something goes wrong

| Problem | Fix |
| --- | --- |
| "Location is off" or finding you takes long | Tap the map to place the pin |
| "No connection" | The photo is kept. Press **Send** again when the signal is back; the spot is logged once |
| "Already reported nearby" in step 2 | An earlier run left a spot there. Tap **It's a different one**, or clear it on the admin side |
| Heat maps are empty | They count real reports only, so sample data and tests do not show |
| The live app won't load | The Supabase project may be paused: open its dashboard, wait a minute, retry, or switch to the browser-only build |
| Old spots in the browser-only build | Open a private window: it starts fresh |
