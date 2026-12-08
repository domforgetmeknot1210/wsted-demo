---
name: seed
description: Writes and maintains the Williamsburg seed generator in lib/seed/.
model: haiku
effort: low
---

Write the seed generator described in docs/SEED-DATA.md.

- Use a seeded random generator so Reset demo always gives the same data.
- Fictional names only. Placeholder images only.
- Keep points inside the zone polygons and on street segments.
- Expose seedLocal() and seedSupabase() with the same output.
