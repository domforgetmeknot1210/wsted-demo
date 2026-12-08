# Setup

Everything here runs on free tiers.

## 1. Local, browser build

Needs Node 20 or later and pnpm.

```bash
pnpm install
cp .env.example .env.local     # leave NEXT_PUBLIC_DATA=local
pnpm dev
```

Open http://localhost:3000/admin and press **Reset demo** to load the Williamsburg seed. Open `/r` and `/op` in other tabs; they stay in sync through BroadcastChannel.

To try the phone views on a real phone on the same Wi-Fi, run `pnpm dev --hostname 0.0.0.0` and open your laptop's local IP. Camera and GPS need HTTPS on most phones, so use the Vercel preview link for real phone tests.

## 2. Supabase build

1. Create a free project at supabase.com. Free projects pause after a week without activity; open the dashboard before each demo.
2. In **Database → Extensions**, enable `postgis` and `pg_cron`.
3. Install the Supabase CLI, then link and push the schema:

   ```bash
   supabase link --project-ref <your-ref>
   supabase db push           # runs supabase/migrations: tables, RLS, functions, cron jobs
   ```

4. Create a private storage bucket named `photos`.
5. Copy the project URL, anon key and service role key into `.env.local`, and set `NEXT_PUBLIC_DATA=supabase`.
6. Seed: `pnpm seed:supabase` (creates demo accounts and two weeks of Williamsburg data).

## 3. Web push

```bash
npx web-push generate-vapid-keys
```

Put the keys in `.env.local` and in Vercel. On iPhone, web push works only when the app is added to the home screen; Android Chrome works in the browser.

## 4. Deploy to Vercel

1. Import the GitHub repo in Vercel.
2. Add the same environment variables. Use `NEXT_PUBLIC_DATA=local` for preview branches and `supabase` for `main`.
3. Every branch gets a preview link; `main` is the demo URL.

## 5. Demo phones

Before a live demo across phones:

- Open the Supabase dashboard so the project is awake.
- On each phone, open the demo URL, sign in with its demo account, and **Add to Home Screen**.
- Allow camera, location and notifications.
- On the admin laptop, press **Reset demo**, then turn on **Simulate reports** if the room needs activity.

| Phone | Account | Role |
| --- | --- | --- |
| Phone 1 | resident@demo | Resident |
| Phone 2 | contractor@demo | Contractor, North Side zone |
| Phone 3 (optional) | volunteer@demo | Volunteer |
| Laptop | admin@demo | Admin |

Demo accounts sign in with magic links sent to addresses you set in `lib/seed/accounts.ts`.
