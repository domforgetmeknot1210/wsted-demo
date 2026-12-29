// The shared build's server with the handover switched on: only the holder of a link gets in without the passcode.
import { expect, it, vi } from 'vitest';
import { emptyMemory } from '../helpers/memoryServer';
import { HANDOVER_METHODS } from '@/lib/data/wire';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';

vi.mock('@/lib/server/PgDocDb', () => import('../helpers/memoryServer'));
vi.mock('next/server', () => ({ after: () => {} }));
vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_BUILDINGS: 'true', NEXT_PUBLIC_HANDOVER: 'true', WSTED_TEAM_PASSCODE: 'test-only passcode',
    SUPABASE_URL: 'http://supabase.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only-key', POSTGRES_URL: 'postgresql://nobody@127.0.0.1:1/none',
  });
});
import { POST } from '@/app/api/store/route';

async function call(method: string, args: unknown[] = [], extra: Record<string, string> = {}) {
  const res = await POST(new Request('http://app.test/api/store', { method: 'POST', headers: { 'x-wsted-device': 'phone-one-0000000000', 'x-real-ip': '203.0.113.1', ...extra }, body: JSON.stringify({ method, args }) }));
  return { ...(await res.json()), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

it('opens the sheet to a phone with the link, and nothing else', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 202 })));
  await emptyMemory();
  await call('whoami');
  const admin = { cookie: (await call('unlockTeam', ['test-only passcode'])).cookie, 'x-wsted-as': DEMO_ACCOUNTS.admin };
  const building = (await call('saveBuilding', [{ name: 'Building A' }], admin)).result;
  const h = (await call('saveHandover', [{ buildingId: building.id, company: 'Clean Co', agreedBy: 'Sam', agreedOn: '2026-12-01' }], admin)).result;
  const { token } = (await call('makeHandoverLink', [h.id], admin)).result;
  const visitor = { 'x-wsted-device': 'phone-two-0000000000' };
  expect(await call('getJobSheet', [token], visitor)).toMatchObject({ ok: true, result: { building: 'Building A' } });
  expect(await call('getJobSheet', ['A'.repeat(43)], visitor)).toMatchObject({ ok: false, code: 'not_found' });
  for (const m of HANDOVER_METHODS.filter((x) => x !== 'getJobSheet')) expect(await call(m, [h.id], visitor), m).toMatchObject({ ok: false, code: 'passcode_required' });
  vi.unstubAllGlobals();
});
