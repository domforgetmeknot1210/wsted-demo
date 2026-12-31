// With the crew side parked and demo mode off, as a public launch would run it: the hidden calls are closed to everyone,
// and residents and admins still have all they need.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyMemory, memory, snapshot } from '../helpers/memoryServer';
import { BUILDING_METHODS, CREW_MODE_METHODS, PARKED_METHODS, SAMPLE_ONLY_METHODS } from '@/lib/data/wire';
import { DEMO_ACCOUNTS, DEMO_SPOT } from '@/lib/seed/accounts';

vi.mock('@/lib/server/PgDocDb', () => import('../helpers/memoryServer'));
vi.mock('next/server', () => ({ after: () => {} }));
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_DEMO_MODE = 'false';
  delete process.env.NEXT_PUBLIC_SHOW_CREW;
  process.env.SUPABASE_URL = 'http://supabase.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-key';
  process.env.POSTGRES_URL = 'postgresql://nobody@127.0.0.1:1/none';
});

import { POST } from '@/app/api/store/route';

const CODE = 'test-only passcode';
const PHOTO = { __blob: Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2]).toString('base64'), type: 'image/jpeg' };
async function call(method: string, args: unknown[] = [], extra: Record<string, string> = {}) {
  const res = await POST(new Request('http://app.test/api/store', {
    method: 'POST', headers: { 'x-wsted-device': 'phone-one-0000000000', 'x-real-ip': '203.0.113.1', ...extra }, body: JSON.stringify({ method, args }),
  }));
  return { ...(await res.json() as { ok: boolean; code?: string; result?: { id: string } }), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
const asAdmin = async () => ({ cookie: (await call('unlockTeam', [CODE])).cookie, 'x-wsted-as': DEMO_ACCOUNTS.admin });

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 202 })));
  process.env.WSTED_TEAM_PASSCODE = CODE;
  await emptyMemory();
  await call('whoami');
});
afterEach(() => { vi.unstubAllGlobals(); delete process.env.WSTED_TEAM_PASSCODE; });

describe('the parked calls', () => {
  it.each([...PARKED_METHODS, ...CREW_MODE_METHODS, ...BUILDING_METHODS, ...SAMPLE_ONLY_METHODS])('%s is refused to a resident and to an admin, and nothing changes', async (method) => {
    const admin = await asAdmin();
    const d = (await memory.dexie.dropoffs.where('status').equals('available').first())!;
    const before = await snapshot();
    for (const who of [{}, admin]) expect(await call(method, [d.id, d.point], who)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(await snapshot()).toBe(before);
  });
  it('the passcode opens no crew account', async () => {
    const { cookie } = await asAdmin();
    for (const id of [DEMO_ACCOUNTS.contractor, DEMO_ACCOUNTS.volunteer]) {
      expect(await call('signInAs', [id], { cookie })).toMatchObject({ ok: false, code: 'forbidden' });
      expect((await call('whoami', [], { cookie, 'x-wsted-as': id })).result).toMatchObject({ role: 'resident' });
    }
  });
});

it('a resident can report, and an admin can sign in and check it, with demo mode off', async () => {
  const sent = await call('createTag', [{ point: DEMO_SPOT, photo: PHOTO }]);
  expect(sent.ok).toBe(true);
  const admin = await asAdmin();
  expect((await call('signInAs', [DEMO_ACCOUNTS.admin], { cookie: admin.cookie })).result).toMatchObject({ role: 'admin' });
  for (const [m, args] of [['listTags', []], ['getTestSpots', []], ['listFeedback', []], ['listEvents', []]] as const) expect((await call(m, [...args], admin)).ok, m).toBe(true);
  expect(await call('moderate', [sent.result!.id, 'approve', undefined, { size: 'small', cleaning: 'easy' }], admin)).toMatchObject({ ok: true });
  expect(await call('listTags')).toMatchObject({ ok: false, code: 'passcode_required' });
});
