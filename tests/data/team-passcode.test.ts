// F1: without the team passcode a phone is a resident and nothing else. Every admin and crew method is called through
// the real route (app/api/store), pretending to be each demo account, against an in-memory database.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyMemory, memory, snapshot } from '../helpers/memoryServer';
import { PUBLIC_METHODS, REMOTE_METHODS, SAMPLE_ONLY_METHODS, type RemoteMethod } from '@/lib/data/wire';
import { DEMO_ACCOUNTS, DEMO_SPOT } from '@/lib/seed/accounts';
import { ownProfileId } from '@/lib/server/hosted';

vi.mock('@/lib/server/PgDocDb', () => import('../helpers/memoryServer'));
vi.mock('next/server', () => ({ after: () => {} }));
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_DEMO_MODE = 'true';
  process.env.NEXT_PUBLIC_CREW_MODE = 'true'; process.env.NEXT_PUBLIC_BUILDINGS = 'true';
  process.env.NEXT_PUBLIC_SHOW_CREW = 'true'; // the crew side too; tests/data/parked.test.ts covers it switched off
  process.env.SUPABASE_URL = 'http://supabase.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-key';
  process.env.POSTGRES_URL = 'postgresql://nobody@127.0.0.1:1/none';
});

import { POST } from '@/app/api/store/route';

const CODE = 'test-only passcode';
const PHONE = 'phone-one-0000000000';
const OTHER = 'phone-two-0000000000';
const PHOTO = { __blob: Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2]).toString('base64'), type: 'image/jpeg' };

type Opts = { as?: string; device?: string; cookie?: string; ip?: string };
async function call(method: string, args: unknown[] = [], { as, device = PHONE, cookie, ip = '203.0.113.1' }: Opts = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'x-wsted-device': device, 'x-real-ip': ip };
  if (as) headers['x-wsted-as'] = as;
  if (cookie) headers.cookie = cookie;
  const res = await POST(new Request('http://app.test/api/store', { method: 'POST', headers, body: JSON.stringify({ method, args }) }));
  const text = await res.text();
  return { ...(JSON.parse(text) as { ok: boolean; code?: string; result?: never }), text, setCookie: res.headers.get('set-cookie') };
}
async function unlock(opts: Opts = {}) {
  const r = await call('unlockTeam', [CODE], opts);
  expect(r.ok).toBe(true);
  return r.setCookie!.split(';')[0];
}

const week = { from: '2020-01-01T00:00:00.000Z', to: '2100-01-01T00:00:00.000Z' };
/** Every admin and crew method, written out so that opening one by mistake fails here. */
const CLOSED: Partial<Record<RemoteMethod, (ids: { tag: string; dropoff: string }) => unknown[]>> = {
  listProfiles: () => [],
  setShift: () => [false],
  listQueue: () => [DEMO_SPOT],
  assignTag: ({ tag }) => [tag, DEMO_ACCOUNTS.contractor],
  claimTag: ({ tag }) => [tag],
  releaseTag: ({ tag }) => [tag],
  arrive: ({ tag }) => [tag, DEMO_SPOT],
  confirmClean: ({ tag }) => [tag, undefined, DEMO_SPOT],
  closeNotCleanable: ({ tag }) => [tag, 'not_found'],
  serviceDropoff: ({ dropoff }) => [dropoff, undefined, 3, DEMO_SPOT],
  listPhotos: ({ tag }) => [{ tagId: tag }],
  listTags: () => [],
  listDropoffLogs: () => [],
  listEvents: () => [],
  moderate: ({ tag }) => [tag, 'reject'], markCleaned: (x) => [x.tag], markStillThere: (x) => [x.tag],
  markTest: (x) => [x.tag, true], getTestSpots: () => [], setTestSpots: () => [true],
  upsertZone: () => [{ id: 'north-side', name: 'Hacked', polygon: [], overdueMinutes: 1 }],
  listBuildings: () => [], saveBuilding: () => [{ name: 'Hacked' }], labelSpot: (x) => [x.tag, { spotNumber: 1 }], getBuildingReport: () => ['b', '2027-01'],
  getCrewNumber: () => [], logSpot: () => [{ point: DEMO_SPOT, spotNumber: 1 }], listCrewSpots: () => [], cleanSpot: (x) => [x.tag, { point: DEMO_SPOT }], closeSpot: (x) => [x.tag, 'not_found'],
  listCrew: () => [], addCrew: () => ['Hacker'], renewCrewCode: () => ['c'], removeCrew: () => ['c'],
  listTraining: () => [], getTrainingPhotos: () => ['trn_1'], addTraining: () => [{ kind: 'no_waste', by: 'HX' }], rateTraining: () => ['trn_1', 'HX', { size: 'small', cleaning: 'easy' }],
  settleTraining: () => ['trn_1', { size: 'small', cleaning: 'easy' }], splitTraining: () => [], deleteTraining: () => ['trn_1'],
  listFeedback: () => [],
  markFeedbackDone: () => ['fb-1', true],
  deleteFeedback: () => ['fb-1'],
  upsertDropoff: ({ dropoff }) => [{ id: dropoff, name: 'Hacked', point: DEMO_SPOT, zoneId: 'north-side' }],
  setDropoffStatus: ({ dropoff }) => [dropoff, 'out_of_service'],
  metrics: () => [week],
  heatmap: () => ['volume', week],
  heatmapReport: () => ['volume', week],
  exportCsv: () => [week],
  runOverdueScan: () => [],
  runClaimExpiry: () => [],
  resetDemo: () => [],
  simulate: () => [true],
};
const closed = Object.keys(CLOSED) as RemoteMethod[];
const TEAM = [DEMO_ACCOUNTS.admin, DEMO_ACCOUNTS.contractor, DEMO_ACCOUNTS.volunteer];

let ids: { tag: string; dropoff: string };
beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 202 }))); // live-update signal
  process.env.WSTED_TEAM_PASSCODE = CODE;
  await emptyMemory();
  await call('whoami'); // first request loads the demo data and makes this phone's account
  ids = { tag: (await memory.dexie.tags.where('status').equals('open').first())!.id, dropoff: (await memory.dexie.dropoffs.toCollection().first())!.id };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete process.env.WSTED_TEAM_PASSCODE; });

describe('without the passcode', () => {
  it('covers every method that is not open to residents', () => {
    expect(REMOTE_METHODS.filter((m) => !PUBLIC_METHODS.includes(m)).sort()).toEqual([...closed, ...SAMPLE_ONLY_METHODS].sort()); // those are refused with the passcode too: parked.test.ts
  });

  describe.each(TEAM)('a phone claiming to be %s', (as) => {
    it.each(closed)('cannot call %s, and nothing changes', async (method) => {
      const before = await snapshot();
      const r = await call(method, CLOSED[method]!(ids), { as });
      expect(r).toMatchObject({ ok: false, code: 'passcode_required' });
      expect(r.text).not.toContain('"result"');
      expect(await snapshot()).toBe(before);
    });
    it('cannot sign in as that account, and stays its own resident', async () => {
      expect(await call('signInAs', [as])).toMatchObject({ ok: false, code: 'passcode_required' });
      expect((await call('whoami', [], { as })).result).toMatchObject({ id: ownProfileId(PHONE), role: 'resident' });
    });
  });

  it('cannot become a volunteer, which would open the crew view and report photos', async () => {
    expect(await call('setVolunteer', [true, true])).toMatchObject({ ok: false, code: 'passcode_required' });
    expect(await call('setVolunteer', [1, true])).toMatchObject({ ok: false, code: 'passcode_required' });
    expect((await call('whoami')).result).toMatchObject({ role: 'resident' });
  });
  it('treats an account that volunteered before as a resident', async () => {
    const id = ownProfileId(PHONE);
    await memory.dexie.profiles.update(id, { role: 'volunteer' });
    expect((await call('whoami')).result).toMatchObject({ id, role: 'resident' });
    expect(await call('getTag', [ids.tag])).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('still lets a resident report, follow the report and use drop-offs', async () => {
    const r = await call('createTag', [{ point: DEMO_SPOT, size: 'small', photo: PHOTO }]);
    expect(r).toMatchObject({ ok: true, result: { status: 'open' } });
    expect((await call('listMyReports')).result).toHaveLength(1);
    expect((await call('listPublicMap')).ok).toBe(true);
    const d = (await memory.dexie.dropoffs.where('status').equals('available').first())!;
    expect((await call('logDrop', [d.id, d.point])).ok).toBe(true);
  });
  it('never tells a resident who reported a tag', async () => {
    const tag = (await memory.dexie.tags.get(ids.tag))!;
    const all = (await Promise.all([call('listPublicMap'), call('checkDuplicate', [tag.point]), call('confirmDuplicate', [tag.id])])).map((r) => { expect(r.ok).toBe(true); return r.text; }).join();
    expect(all).toContain(tag.id);
    expect(all).not.toMatch(/reporterId|assigneeId/);
  });
});

describe('with the passcode', () => {
  it('opens every admin and crew method to the right role, which the normal rules then check', async () => {
    const cookie = await unlock();
    expect((await call('teamAccess', [], { cookie })).result).toBe('unlocked');
    expect((await call('signInAs', ['admin'], { cookie })).result).toMatchObject({ role: 'admin' });
    for (const m of closed) expect((await call(m, CLOSED[m]!(ids), { cookie, as: DEMO_ACCOUNTS.admin })).code, m).not.toBe('passcode_required');
    expect((await call('metrics', [week], { cookie, as: DEMO_ACCOUNTS.admin })).ok).toBe(true);
    expect((await call('listQueue', [], { cookie, as: DEMO_ACCOUNTS.contractor })).ok).toBe(true);
    // A crew account is still not an admin, and the phone's own account is still a resident.
    expect(await call('metrics', [week], { cookie, as: DEMO_ACCOUNTS.contractor })).toMatchObject({ code: 'forbidden' });
    expect(await call('metrics', [week], { cookie })).toMatchObject({ code: 'forbidden' });
    expect((await call('setVolunteer', [true, true], { cookie })).result).toMatchObject({ role: 'volunteer' });
  });
  it('sets a cookie that page scripts and other sites cannot use, and never echoes the passcode', async () => {
    const r = await call('unlockTeam', [CODE]);
    expect(r.setCookie).toMatch(/HttpOnly/);
    expect(r.setCookie).toMatch(/SameSite=Strict/);
    expect(r.setCookie + r.text).not.toContain(CODE);
  });
  it('refuses a cookie from another phone, a changed one, an old one, and any after the passcode changes', async () => {
    const cookie = await unlock();
    const access = async (o: Opts) => (await call('teamAccess', [], o)).result;
    expect(await access({ cookie, device: OTHER })).toBe('locked');
    expect(await access({ cookie: cookie.replace(/=\d/, '=9') })).toBe('locked');
    expect(await access({ cookie: cookie.slice(0, -1) + (cookie.endsWith('0') ? '1' : '0') })).toBe('locked');
    process.env.WSTED_TEAM_PASSCODE = 'a new one';
    expect(await access({ cookie })).toBe('locked');
    process.env.WSTED_TEAM_PASSCODE = CODE;
    expect(await access({ cookie })).toBe('unlocked');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 4 * 3_600_000 + 1000 });
    expect(await access({ cookie })).toBe('locked');
  });
  it('clears the cookie when the phone is locked', async () => {
    expect((await call('lockTeam', [], { cookie: await unlock() })).setCookie).toMatch(/=;.*Max-Age=0/);
  });
});

describe('getting the passcode wrong', () => {
  it.each(['', 'nope', CODE + 'x', null, 0, { a: 1 }, [CODE]])('refuses %j', async (typed) => {
    const r = await call('unlockTeam', [typed]);
    expect(r).toMatchObject({ ok: false, code: 'passcode_wrong' });
    expect(r.setCookie).toBeNull();
  });
  it('stops after 10 tries from one address, even with the right one, and lets it try again later', async () => {
    for (let i = 0; i < 10; i++) expect((await call('unlockTeam', [`guess ${i}`], { device: `phone-${i}-0000000000000` })).code).toBe('passcode_wrong');
    expect((await call('unlockTeam', [CODE])).code).toBe('rate_limited');
    expect((await call('unlockTeam', [CODE], { ip: '203.0.113.2' })).ok).toBe(true);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * 60_000 });
    expect((await call('unlockTeam', [CODE])).ok).toBe(true);
  });
  it('does not store the network address', async () => {
    await call('unlockTeam', ['nope']);
    expect([...memory.meta.entries()].join()).not.toContain('203.0.113.1');
  });
});

describe('when no passcode is set on the server', () => {
  it.each([undefined, '', '   '])('refuses everyone (%j), including phones that were unlocked before', async (value) => {
    const cookie = await unlock();
    if (value === undefined) delete process.env.WSTED_TEAM_PASSCODE; else process.env.WSTED_TEAM_PASSCODE = value;
    for (const typed of ['', '   ', 'undefined', CODE]) expect(await call('unlockTeam', [typed])).toMatchObject({ ok: false, code: 'passcode_required' });
    expect((await call('teamAccess', [], { cookie })).result).toBe('locked');
    expect(await call('exportCsv', [week], { cookie, as: DEMO_ACCOUNTS.admin })).toMatchObject({ ok: false, code: 'passcode_required' });
  });
});

describe('the code itself', () => {
  const root = path.resolve(__dirname, '../..');
  const files = (d: string): string[] => readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  it('reads secrets in server files only, so none can reach a browser', () => {
    const readers = ['app', 'components', 'lib'].flatMap(files).filter((f) => /\.tsx?$/.test(f) && /WSTED_TEAM_PASSCODE|SERVICE_ROLE|SECRET_KEY|CRON_SECRET/.test(readFileSync(path.join(root, f), 'utf8')));
    expect(readers.length).toBeGreaterThan(0);
    for (const f of readers) expect(f).toMatch(/^(lib\/server|app\/api)\//);
  });
  it('has no Reset demo on the menu, where one press would put the samples back on everyone’s map', () => {
    const shell = readFileSync(path.join(root, 'components/admin/AdminShell.tsx'), 'utf8');
    expect(shell).not.toMatch(/resetDemo|Reset demo/);
    expect(shell).toMatch(/useState<TeamAccess>\('locked'\)/);
  });
});
