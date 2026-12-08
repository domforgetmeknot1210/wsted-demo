# Seed data

`lib/seed/` generates two weeks of synthetic Williamsburg activity so heat maps and metrics read well on first open. Everything is fictional. The generator is seeded, so **Reset demo** always restores the same pattern of data, placed relative to the moment you press it: tags that are 7 hours old at reset are 7 hours old on screen. Peak hours assume New York standard time (UTC−5), which is right for a December demo.

## Contents

| Item | Count | Notes |
| --- | --- | --- |
| Zones | 4 | North Side, South Side, East Williamsburg, Waterfront; overdue 360 min each |
| Drop-offs | 6 | One starts Full, one Out of service |
| Contractors | 4 | Two on shift at reset |
| Volunteers | 8 | Radii 200 to 400 m |
| Residents | 40 | Fictional names, no real addresses |
| Admin | 1 | |
| Tags | Generated across 14 days | Most cleaned; a handful open at reset, some of them overdue |

## Deliberate patterns

These give the dashboard something to say in a demo:

- Reports peak in the morning and evening dog-walking hours.
- Two repeat hot spots: a stretch near the park edge and a block of Berry Street.
- South Side cleans fewer tags within 6 hours, so it is the zone flagged below the 90% on-time target.
- Volunteers clean a larger share near the waterfront.

## Rules

- Never hand-edit generated data. Change the generator and regenerate.
- Points stay inside the four zone polygons and snap to street segments, so no tag sits in the middle of a block.
- Photos are placeholder images, never real street photos.
- The figures this generates are demo values. Label them as such wherever they appear outside the app.
