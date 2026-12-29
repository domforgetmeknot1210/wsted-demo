// pnpm e2e:crew: the cleaning service (crew, buildings, the building report, the handover) in a real browser, with its switches on.
// Browser-only build on this computer, like playwright.config.ts: it never reaches a preview, the live app or a database.
import { defineConfig } from '@playwright/test';
import base from './playwright.config';

const PORT = 3213;
const server = base.webServer as { env: Record<string, string> };

export default defineConfig({ // spread, not defineConfig(base, …): that would start both servers
  ...base,
  testDir: 'tests/e2e/crew',
  testIgnore: [],
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  webServer: {
    ...server,
    command: `pnpm build && pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    env: { ...server.env, NEXT_PUBLIC_CREW_MODE: 'true', NEXT_PUBLIC_BUILDINGS: 'true', NEXT_PUBLIC_HANDOVER: 'true' },
  },
});
