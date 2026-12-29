// pnpm e2e:shared: the admin passcode and a lost signal in a real browser, on the shared build with a database on this computer.
//   WSTED_TEST_PG_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm e2e:shared
// It resets that database, so it refuses any address that is not this computer. Supabase itself is not needed.
import { defineConfig, devices } from '@playwright/test';

const db = process.env.WSTED_TEST_PG_URL ?? '';
if (!db || !['127.0.0.1', 'localhost'].includes(new URL(db).hostname)) throw new Error('Set WSTED_TEST_PG_URL to a Postgres database on this computer');

const PORT = 3211;
const SUPABASE = 'http://127.0.0.1:54399'; // nothing listens here: live updates and photo storage are off in this run
process.env.WSTED_E2E_PASSCODE ??= crypto.randomUUID(); // made up for each run

export default defineConfig({
  testDir: 'tests/e2e/shared',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: 'list',
  use: { ...devices['Pixel 7'], baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  webServer: {
    command: `pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      POSTGRES_URL: db, POSTGRES_URL_NON_POOLING: db, SUPABASE_URL: SUPABASE, NEXT_PUBLIC_SUPABASE_URL: SUPABASE,
      SUPABASE_SERVICE_ROLE_KEY: 'local-test-only', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'local-test-only', CRON_SECRET: '',
      NEXT_PUBLIC_DATA: 'supabase', NEXT_PUBLIC_DEMO_MODE: 'true', NEXT_PUBLIC_SHOW_CREW: 'false', NEXT_PUBLIC_CREW_MODE: 'false', NEXT_PUBLIC_BUILDINGS: 'false', WSTED_TEAM_PASSCODE: process.env.WSTED_E2E_PASSCODE,
    },
  },
});
