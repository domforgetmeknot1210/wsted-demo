# Setup

Everything here runs on free tiers.

## 1. Local, browser build

Needs Node 20 or later and pnpm.

```bash
pnpm install
cp .env.example .env.local     # leave NEXT_PUBLIC_DATA=local
pnpm dev
```

Open http://localhost:3000. The first visit loads the Williamsburg seed by itself. Open `/r` and `/admin` in two tabs; they stay in sync through BroadcastChannel.

To try the phone views on a real phone on the same Wi-Fi, run `pnpm dev --hostname 0.0.0.0` and open your laptop's local IP. Camera and GPS need HTTPS on most phones, so use the Vercel preview link for real phone tests.

**Automated demo run:** `pnpm e2e` plays `docs/DEMO-SCRIPT.md` in a real browser (first time: `pnpm exec playwright install chromium`). It always uses the browser-only build on your computer. `pnpm e2e:shared` checks the team passcode screens against a Postgres database on your computer (`WSTED_TEST_PG_URL`); it resets that database and refuses any other address. Never point tests at a preview or the live app: previews use the live database.

**Security headers** are set in `lib/server/securityHeaders.ts`. A new outside service (another map, analytics) has to be added there or the browser blocks it.

## 2. Shared build (Supabase)

The shared build keeps one database for every phone: tags, the event log, people, zones and drop-offs in Postgres; photos in a private Storage bucket (deleted after 1 day); live updates through Supabase Realtime. Screens call the same DataStore; on the server, `app/api/store` runs the same business logic (`lib/data/CoreStore.ts`) over Postgres (`lib/server/PgDocDb.ts`). The tables have row level security on and no policies, so only the app's server can read or write them.

**Hosted (Vercel):** add Supabase from the Vercel Marketplace (project → Storage → Create Database → Supabase, Free plan) and connect it to all environments. Vercel stores the keys. Each build runs `scripts/migrate.mjs`, which applies `supabase/migrations/*.sql` once each. On first use the app loads the Williamsburg demo data by itself. Set `NEXT_PUBLIC_DATA=supabase` (or remove `NEXT_PUBLIC_DATA`; the app picks the shared build when Supabase keys are present).

**Live updates** use a private Supabase Realtime channel: phones can listen, and only the server can send. The rule is in `supabase/migrations/20261224000001_live_channel.sql`. Once that version is live, turn off **Allow public access to channels** in Supabase (Realtime, then Settings), so nobody can use the project's open channels either. Saving there disconnects every open screen for a moment; they reconnect by themselves. Previews get live updates only after the migration has run on production.

**Local:** needs Docker.

```bash
npx supabase start -x studio,edge-runtime,logflare,vector,mailpit,imgproxy,supavisor,postgres-meta
pnpm db:migrate            # with POSTGRES_URL_NON_POOLING=postgresql://postgres:postgres@127.0.0.1:54322/postgres
pnpm test:pg               # the DataStore contract against Postgres
```

Then put the local URL and keys from `npx supabase status` in `.env.local` with `NEXT_PUBLIC_DATA=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `POSTGRES_URL`.

**Who is who:** each phone gets its own resident account from a random device id kept in the browser. A report shows on the map right away, and an admin checks it after. **Team sign-in**, at the foot of About, opens the admin side, once that phone has entered the team passcode. Crew demo accounts work only with `NEXT_PUBLIC_SHOW_CREW=true` and demo mode on.

**Team passcode:** set `WSTED_TEAM_PASSCODE` in Vercel (Production, marked Sensitive; at least 12 characters, not a word). Until it is set, crew, volunteer and admin views refuse everyone. A phone stays unlocked for 4 hours; **Lock this phone** in the role menu ends that sooner. Changing the passcode and redeploying locks every phone. Leave it unset for Preview while previews share the live database.

**Scheduled jobs:** `vercel.json` has Vercel call `/api/jobs` every 15 minutes to delete photos older than a day, send overdue alerts and release expired claims. Set `CRON_SECRET` in Vercel (Production; at least 16 random characters) before deploying; without it the route refuses everyone. Runs start only on production, never on previews. Check them in Vercel under the project's schedules. A photo can stay up to about half an hour past its day. The run also deletes any stored file past its day that no record points to, and a rejected report's photo goes as soon as an admin rejects it.

Why Vercel Schedules (checked 2026-12-21): Vercel Cron runs only once a day on the free plan. Its replacement, Schedules, allows a run every 15 minutes and 5,000 a month; this uses about 3,000. It is in beta. Supabase `pg_cron` could run every minute, but deleting photo files needs the app's server, so it would mean a second copy of the secret in the database just to call this same route. If the schedule has not run for 25 minutes, app traffic runs the jobs instead, so photos still go. If Schedules lets us down, `pg_cron` can take over calling `/api/jobs` with no change to the app.

## 3. Web push

```bash
npx web-push generate-vapid-keys
```

Put the keys in `.env.local` and in Vercel. On iPhone, web push works only when the app is added to the home screen; Android Chrome works in the browser.

## 4. Deploy to Vercel

1. Import the GitHub repo in Vercel.
2. Add Supabase from the Vercel Marketplace (see section 2); it sets the database keys for every environment.
3. Every branch gets a preview link; `main` is the demo URL.

## 5. Demo phones

Before a live demo across phones:

- Open the Supabase dashboard so the project is awake.
- On each phone, open the demo URL, sign in with its demo account, and **Add to Home Screen**.
- Allow camera, location and notifications.
- On crew phones and the admin laptop, pick the role and enter the team passcode.
- On the admin laptop, press **Reset demo**, then turn on **Simulate reports** if the room needs activity.

| Phone | Account | Role |
| --- | --- | --- |
| Phone 1 | resident@demo | Resident |
| Phone 2 | contractor@demo | Contractor, North Side zone |
| Phone 3 (optional) | volunteer@demo | Volunteer |
| Laptop | admin@demo | Admin |

Demo accounts sign in with magic links sent to addresses you set in `lib/seed/accounts.ts`.
