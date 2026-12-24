# WSTED Pet Waste demo app

A working demo of WSTED Pet Waste, a neighborhood service in Williamsburg, Brooklyn. Residents report dog waste with a photo and use street drop-offs. Contractors and volunteers clean up and prove it with an after photo. Admins dispatch, track and read heat maps.

Built by It's the WaterBoys. Demo scope: Brooklyn only.

## What's in the demo

| Role | Route | Device | Main jobs |
| --- | --- | --- | --- |
| Resident | `/r` | Phone | Report waste, see the map, use drop-offs, track reports |
| Contractor | `/op` | Phone | Shift on/off, queue, alerts, verify cleanups, service drop-offs |
| Volunteer | `/op` | Phone | See nearby tags, claim for 30 min, verify cleanups |
| Admin | `/admin` | Desktop | Live map, dispatch, heat maps, metrics, moderation, zones, CSV export |

Two loops share the same crews:

- **Cleanup loop:** report → open tag → alert → assign or claim → on site → cleaned (after photo within 25 m)
- **Drop-off loop:** available → full (reported) → serviced (photo and bag count) → available

## Two builds, one codebase

Screens call one `DataStore` interface. An environment flag picks the build.

| Build | Flag | Data | Use |
| --- | --- | --- | --- |
| Browser | `NEXT_PUBLIC_DATA=local` | IndexedDB (Dexie), BroadcastChannel sync across tabs | Building, one-laptop demos |
| Supabase | `NEXT_PUBLIC_DATA=supabase` | Postgres + PostGIS, Auth, Storage, Realtime, pg_cron | Live demos across phones |

## Quick start

```bash
pnpm install
cp .env.example .env.local     # NEXT_PUBLIC_DATA=local needs nothing else
pnpm dev                       # http://localhost:3000
```

Open `/`, press Enter and agree to the terms. The browser-only build loads its sample data on the first visit. **Team sign-in**, at the foot of About, opens the admin side. Full setup, including Supabase: [docs/SETUP.md](docs/SETUP.md).

## Docs

| Doc | What it covers |
| --- | --- |
| [docs/SETUP.md](docs/SETUP.md) | Local setup, Supabase project, Vercel deploy, demo phones |
| [docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md) | The 5-minute walkthrough, step by step |
| [docs/API.md](docs/API.md) | Every `DataStore` action and query, mapped to PRD stories |
| [docs/SEED-DATA.md](docs/SEED-DATA.md) | What the Williamsburg seed contains and why |
| [docs/BUILD-PLAN.md](docs/BUILD-PLAN.md) | Phases, checkpoints and Claude Code kickoff prompts |
| [CHANGELOG.md](CHANGELOG.md) | Release notes for each version |
| [CLAUDE.md](CLAUDE.md) | Rules for Claude Code working in this repo |

Product and system specs live in the studio's artifacts: the PRD, the system architecture doc and the key screen designs. Story IDs in code and tests (R1, C5, A3) refer to the PRD.

## Stack

Next.js 16 (App Router), TypeScript, Tailwind 4, PWA · MapLibre GL with the free OpenFreeMap Positron basemap, deck.gl H3 hex layer, h3-js · Dexie · Supabase · Web Push · Vercel · Vitest, Playwright.
