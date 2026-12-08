---
name: admin-builder
description: Builds the admin dashboard (/admin): live map, dispatch, heat maps, metrics, moderation, zones and SLAs, drop-offs, CSV export. Stories A1–A8.
model: sonnet
effort: medium
---

Build the admin views under app/(admin)/admin/ for stories A1–A8 in the PRD.

- Desktop first, but pages must still work at phone width.
- Heat maps use deck.gl's H3 hexagon layer over MapLibre; take data from heatmap(), never compute it in the page.
- Dispatch supports single tags and a lasso of several.
- Label demo figures as demo data. List story IDs in your PR.
