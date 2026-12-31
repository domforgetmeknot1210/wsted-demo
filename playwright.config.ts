// pnpm e2e: runs docs/DEMO-SCRIPT.md in a real browser against the browser-only build, on this computer.
// The address and the settings below are fixed on purpose: this run must never reach a preview, the live app or a
// database, whatever is in .env.local or the shell.
import { defineConfig, devices } from '@playwright/test';

const PORT = 3210;
const NO_DATABASE = Object.fromEntries([
  'POSTGRES_URL', 'POSTGRES_URL_NON_POOLING', 'DATABASE_URL', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
].map((k) => [k, '']));

export default defineConfig({
  testDir: 'tests/e2e',
  testIgnore: ['**/shared/**', '**/crew/**', '**/samples/**', '**/weak/**'],
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { ...devices['Pixel 7'], baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  webServer: {
    command: `pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: { ...NO_DATABASE, NEXT_PUBLIC_DATA: 'local', NEXT_PUBLIC_DEMO_MODE: 'true', NEXT_PUBLIC_SHOW_CREW: 'false', NEXT_PUBLIC_CREW_MODE: 'false', NEXT_PUBLIC_BUILDINGS: 'false', NEXT_PUBLIC_PHOTO_CHECK: '' },
  },
});
