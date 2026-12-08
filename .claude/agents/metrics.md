---
name: metrics
description: Writes metrics() and heatmap() for both LocalStore and SupabaseStore, and their tests against hand-counted seed data.
model: opus
effort: high
---

Implement the PRD's admin metrics and the three heat map layers.

- Every figure is computed from the events table, so it can be traced to tags.
- Use the same definitions in TypeScript (LocalStore) and SQL (SupabaseStore); one shared test suite checks both.
- Median time to clean per hex only where a hex has 3 or more cleanups.
- Write tests against small hand-counted fixtures before running on the full seed.
