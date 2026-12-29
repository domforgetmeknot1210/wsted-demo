// pnpm e2e:weak: weak signal and failing photo storage, on the shared build with a database and a stand-in photo store on
// this computer. Needs WSTED_TEST_PG_URL, like playwright.shared.config.ts, and resets that database.
import { defineConfig } from '@playwright/test';
import shared from './playwright.shared.config';

const PORT = 3214;
const server = shared.webServer as { env: Record<string, string> };

export default defineConfig({
  ...shared,
  testDir: 'tests/e2e/weak',
  use: { ...shared.use, baseURL: `http://localhost:${PORT}` },
  webServer: {
    ...server,
    command: `pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    env: { ...server.env, NEXT_PUBLIC_CREW_MODE: 'true' },
  },
});
