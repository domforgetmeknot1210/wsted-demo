// A crew member's own sign-in through the real route: the cookie works on one phone, for crew calls only, and ends when
// an admin says so.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyMemory, memory, snapshot } from '../helpers/memoryServer';
import { DEMO_ACCOUNTS, DEMO_SPOT } from '@/lib/seed/accounts';
import { ownProfileId } from '@/lib/server/hosted';

vi.mock('@/lib/server/PgDocDb', () => import('../helpers/memoryServer'));
vi.mock('next/server', () => ({ after: () => {} }));
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_DEMO_MODE = 'true';
  process.env.NEXT_PUBLIC_CREW_MODE = 'true';
  process.env.SUPABASE_URL = 'http://supabase.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-key';
  process.env.POSTGRES_URL = 'postgresql://nobody@127.0.0.1:1/none';
});
import { POST } from '@/app/api/store/route';

const PASSCODE = 'test-only passcode';
const [ADMIN, ANA, BEN, STRANGER] = ['admin', 'ana', 'ben', 'stranger'].map((n) => `phone-${n}-0000000000`);
const PHOTO = { __blob: Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2]).toString('base64'), type: 'image/jpeg' };
type Opts = { as?: string; device?: string; cookie?: string; ip?: string };
async function call(method: string, args: unknown[] = [], { as, device = STRANGER, cookie, ip = '203.0.113.1' }: Opts = {}) {
  const headers: Record<string, string> = { 'x-wsted-device': device, 'x-real-ip': ip, ...(as ? { 'x-wsted-as': as } : {}), ...(cookie ? { cookie } : {}) };
  const res = await POST(new Request('http://app.test/api/store', { method: 'POST', headers, body: JSON.stringify({ method, args }) }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { ...(await res.json() as { ok: boolean; code?: string; result?: any }), setCookie: res.headers.get('set-cookie') };
}

let admin: Opts;
const add = async (name: string) => (await call('addCrew', [name], admin)).result as { member: { id: string }; code: string };
async function signIn(code: string, device: string): Promise<Required<Pick<Opts, 'as' | 'device' | 'cookie'>>> {
  const r = await call('enterCrewCode', [code], { device });
  expect(r.ok).toBe(true);
  return { as: r.result.id, device, cookie: r.setCookie!.split(';')[0] };
}

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 202 })));
  process.env.WSTED_TEAM_PASSCODE = PASSCODE;
  await emptyMemory();
  const r = await call('unlockTeam', [PASSCODE], { device: ADMIN });
  admin = { as: DEMO_ACCOUNTS.admin, device: ADMIN, cookie: r.setCookie!.split(';')[0] };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete process.env.WSTED_TEAM_PASSCODE; });

describe('crew sign-in', () => {
  it('one phone logs, another cleans', async () => {
    const [a, b] = [await add('Ana'), await add('Ben')];
    const [ana, ben] = [await signIn(a.code, ANA), await signIn(b.code, BEN)];
    const n = (await call('getCrewNumber', [], ana)).result;
    const spot = await call('logSpot', [{ photo: PHOTO, point: DEMO_SPOT, spotNumber: n }], ana);
    expect(spot).toMatchObject({ ok: true, result: { spotNumber: n } });
    expect((await call('listCrewSpots', [], ben)).result.find((s: { id: string }) => s.id === spot.result.id)).toMatchObject({ loggedBy: 'Ana' });
    expect(await call('cleanSpot', [spot.result.id, { photo: PHOTO, point: DEMO_SPOT }], ben)).toMatchObject({ ok: true });
    expect(await memory.dexie.tags.get(spot.result.id)).toMatchObject({ status: 'cleaned' });
  });

  it('the cookie is no use on another phone, changed, or for another person', async () => {
    const [a, b] = [await add('Ana'), await add('Ben')];
    const ana = await signIn(a.code, ANA);
    const before = await snapshot();
    const wrong: Opts[] = [
      { ...ana, device: STRANGER }, { ...ana, cookie: undefined }, { ...ana, as: b.member.id }, { ...ana, as: DEMO_ACCOUNTS.admin },
      { ...ana, cookie: ana.cookie.replace(a.member.id, b.member.id), as: b.member.id }, { ...ana, cookie: ana.cookie.replace(/\.\d{13}\./, '.9999999999999.') },
    ];
    for (const o of wrong) expect(await call('getCrewNumber', [], o)).toMatchObject({ ok: false, code: 'passcode_required' });
    expect(await snapshot()).toBe(before);
  });

  it('opens nothing that belongs to admins', async () => {
    const ana = await signIn((await add('Ana')).code, ANA);
    const tag = (await memory.dexie.tags.where('status').equals('open').first())!.id;
    for (const as of [ana.as, DEMO_ACCOUNTS.admin]) {
      for (const [m, args] of [['listTags', []], ['listEvents', []], ['moderate', [tag, 'reject']], ['listCrew', []], ['addCrew', ['Eve']], ['removeCrew', [ana.as]], ['exportCsv', [{}]], ['listFeedback', []], ['resetDemo', []]] as const) {
        expect(await call(m, [...args], { ...ana, as }), m).toMatchObject({ ok: false });
      }
    }
    expect(await call('signInAs', [DEMO_ACCOUNTS.admin], ana)).toMatchObject({ ok: false, code: 'passcode_required' });
    expect(await memory.dexie.tags.get(tag)).toMatchObject({ status: 'open' });
  });

  it.each(['removeCrew', 'renewCrewCode'])('%s ends the sign-in at once', async (method) => {
    const { member, code } = await add('Ana');
    const ana = await signIn(code, ANA);
    expect((await call('getCrewMember', [], ana)).result).toMatchObject({ id: member.id });
    expect((await call(method, [member.id], admin)).ok).toBe(true);
    expect((await call('getCrewMember', [], ana)).result).toBeNull();
    expect(await call('listCrewSpots', [], ana)).toMatchObject({ ok: false, code: 'passcode_required' });
    expect(await call('enterCrewCode', [code], { device: ANA })).toMatchObject({ ok: false, code: 'passcode_wrong' });
    expect((await call('whoami', [], ana)).result).toMatchObject({ id: ownProfileId(ANA), role: 'resident' });
  });

  it('lasts 30 days, and signing out clears it', async () => {
    const ana = await signIn((await add('Ana')).code, ANA);
    expect((await call('leaveCrew', [], ana)).setCookie).toMatch(/Max-Age=0/);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 29 * 86_400_000 });
    expect((await call('getCrewMember', [], ana)).result).not.toBeNull();
    vi.setSystemTime(Date.now() + 2 * 86_400_000);
    expect((await call('getCrewMember', [], ana)).result).toBeNull();
  });

  it('stops guessing after 10 tries, even with the right code', async () => {
    const { code } = await add('Ana');
    for (let i = 0; i < 10; i++) expect(await call('enterCrewCode', ['2222-2222-2222'])).toMatchObject({ code: 'passcode_wrong' });
    expect(await call('enterCrewCode', [code])).toMatchObject({ code: 'rate_limited' });
    expect(await call('enterCrewCode', [code], { ip: '203.0.113.9' })).toMatchObject({ ok: true });
  });

  it('never sends a code or its hash to a phone, except once to the admin who made it', async () => {
    const { code } = await add('Ana');
    const ana = await signIn(code, ANA);
    const seen = JSON.stringify([await call('listCrew', [], admin), await call('getCrewMember', [], ana), await call('listCrewSpots', [], ana), await call('listProfiles', [], admin)]);
    expect(seen).not.toMatch(/codeHash/);
    expect(seen).not.toContain(code);
  });
});
