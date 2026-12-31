// pnpm e2e:samples: the photo check and the 311 draft on the admin side, in a real browser, with made-up spots.
// Same safety as playwright.config.ts: this computer only, no database, no AI service, and nothing goes to 311.
import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

const PORT = 3212;
const server = base.webServer as { env: Record<string, string> };

export default defineConfig({
  ...base,
  testDir: 'tests/e2e/samples',
  testIgnore: [],
  use: { ...devices['Pixel 7'], baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  webServer: { ...server, command: `pnpm build && pnpm start -p ${PORT}`, url: `http://localhost:${PORT}`, timeout: 240_000, env: { ...server.env, NEXT_PUBLIC_PHOTO_CHECK: 'samples', NEXT_PUBLIC_BUILDINGS: 'true' } },
});
