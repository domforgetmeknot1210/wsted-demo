// Handing a building to another company: permission, the private link and the job sheet, through the store. The browser build always; the shared
// build's Postgres when WSTED_TEST_PG_URL is set.
import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { CoreStore } from '@/lib/data/CoreStore';
import { LocalStore } from '@/lib/data/LocalStore';
import { DataError } from '@/lib/data/errors';
import type { SeedData } from '@/lib/data/types';
import { ZONES } from '@/lib/geo/williamsburg';
import { PgDocDb } from '@/lib/server/PgDocDb';

const T0 = '2027-01-05T15:00:00.000Z';
const P = { lat: 40.7181, lng: -73.9571 };
const at = (i: number) => ({ lat: P.lat + i * 0.0005, lng: P.lng });
const day = (n: number) => new Date(Date.parse(T0) + n * 864e5).toISOString();
const photo = () => new Blob(['x'], { type: 'image/jpeg' });
const seed = (): SeedData => ({
  zones: ZONES, dropoffs: [], tags: [], events: [], dropoffLogs: [],
  profiles: [{ id: 'admin', role: 'admin', displayName: 'Ada', reportCount: 0 }, { id: 'res', role: 'resident', displayName: 'Rae', reportCount: 0 }],
});
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof DataError ? e.code : String(e); } };

const PG_URL = process.env.WSTED_TEST_PG_URL;
const sql = PG_URL ? postgres(PG_URL, { max: 4, prepare: false, onnotice: () => {} }) : null;
const files = new Set<string>();
const pg = sql ? new PgDocDb(sql, {
  put: async (p) => { files.add(p); }, signedUrl: async (p) => `memory://${p}`, remove: async (ps) => { ps.forEach((p) => files.delete(p)); }, storedBefore: async () => [],
}) : null;
afterAll(async () => { await sql?.end(); });

const builds: [string, (clock: { now: string }) => Promise<{ store: CoreStore; end: () => Promise<void> }>][] = [
  ['browser', async (clock) => {
    const store = new LocalStore({ dbName: `b-${Math.random()}`, now: () => clock.now, seed, sessionKey: 'b', sanitizePhoto: async (b) => b });
    return { store, end: () => store.destroy() };
  }],
  ...(pg ? [['Postgres', async (clock: { now: string }) => {
    await pg.truncateAll(); files.clear();
    let actor: string | null = null;
    const store = new CoreStore({
      db: pg.db, now: () => clock.now, seed, session: { get: () => actor, set: (id) => { actor = id; } },
      sanitizePhoto: async (b) => b, storePhoto: (p) => pg.storePhoto(p), removePhotoFiles: (ps) => pg.removePhotoFiles(ps),
    });
    return { store, end: async () => {} };
  }] as [string, (clock: { now: string }) => Promise<{ store: CoreStore; end: () => Promise<void> }>]] : []),
];

describe.each(builds)('%s build', (name, make) => {
  const clock = { now: T0 };
  let store: CoreStore;
  let end: () => Promise<void>;
  let ids: string[];
  let building: string;
  beforeEach(async () => {
    clock.now = T0;
    ({ store, end } = await make(clock));
    await store.resetDemo();
    await store.signInAs('res');
    ids = [];
    for (const i of [0, 1, 2]) ids.push((await store.createTag({ photo: photo(), point: at(i) })).id);
    await store.signInAs('admin');
    building = (await store.saveBuilding({ name: 'Building A' })).id;
    await store.labelSpot(ids[0], { buildingId: building, spotNumber: 7 });
  });
  const agreed = () => ({ buildingId: building, company: 'Clean Co', agreedBy: 'Sam', agreedOn: '2027-01-05', feeDollars: 250 });
  afterEach(() => end());

  it('shares nothing until the building has agreed', async () => {
    const h = await store.saveHandover({ buildingId: building, company: 'Clean Co' });
    expect(await code(store.makeHandoverLink(h.id))).toBe('no_permission');
    expect(await code(store.setHandoverStatus(h.id, 'sent'))).toBe('no_permission');
    expect((await store.getJobSheetPreview(h.id)).building).toBe('Building A'); // the admin can still look
    expect((await store.listHandovers())[0]).toMatchObject({ status: 'draft' });
    await store.saveHandover({ ...agreed(), id: h.id });
    expect(await code(store.makeHandoverLink(h.id))).toBe('ok');
  });

  it('opens one sheet for whoever holds the link, until it expires', async () => {
    const h = await store.saveHandover(agreed());
    const { token, handover } = await store.makeHandoverLink(h.id);
    expect(handover.link).toEqual({ expiresAt: day(14) });
    expect(JSON.stringify(await store.listHandovers())).not.toMatch(/hash/);
    await store.signInAs('res');
    const sheet = await store.getJobSheet(token);
    expect(sheet).toMatchObject({ building: 'Building A', company: 'Clean Co', expiresAt: day(14), spots: [{ spotNumber: 7, state: 'street' }] });
    expect(sheet.spots).toHaveLength(1);
    expect(sheet.spots[0].before).toBeUndefined(); // a neighbor's photo is never shared
    expect(JSON.stringify(sheet)).not.toMatch(/250|Sam|"res"/);
    for (const bad of ['', 'x'.repeat(43), `${token}x`, null, { a: 1 }]) expect(await code(store.getJobSheet(bad as string))).toBe('not_found');
    clock.now = day(14);
    expect(await code(store.getJobSheet(token))).toBe('not_found');
  });

  it('switches the link off by hand, by a new link, by a change of permission, and by deleting', async () => {
    const h = await store.saveHandover(agreed());
    const link = async () => (await store.makeHandoverLink(h.id)).token;
    const one = await link();
    await store.endHandoverLink(h.id);
    expect(await code(store.getJobSheet(one))).toBe('not_found');
    const two = await link();
    const three = await link();
    expect([await code(store.getJobSheet(two)), await code(store.getJobSheet(three))]).toEqual(['not_found', 'ok']);
    await store.saveHandover({ ...agreed(), id: h.id, access: 'Side gate' }); // not about the permission
    expect((await store.getJobSheet(three)).access).toBe('Side gate');
    await store.saveHandover({ ...agreed(), id: h.id, company: 'Other Co' });
    expect(await code(store.getJobSheet(three))).toBe('not_found');
    const four = await link();
    await store.deleteHandover(h.id);
    expect(await code(store.getJobSheet(four))).toBe('not_found');
    expect(await store.listHandovers()).toEqual([]);
  });

  it('keeps every change of status, and the fee', async () => {
    const h = await store.saveHandover(agreed());
    for (const s of ['sent', 'quoted', 'quoted', 'signed', 'paid'] as const) { clock.now = new Date(Date.parse(clock.now) + 60_000).toISOString(); await store.setHandoverStatus(h.id, s); }
    const [row] = await store.listHandovers();
    expect(row).toMatchObject({ status: 'paid', feeDollars: 250 });
    expect(row.steps.map((s) => s.to)).toEqual(['draft', 'sent', 'quoted', 'signed', 'paid']);
    expect(await code(store.setHandoverStatus(h.id, 'gone' as never))).toBe('bad_label');
  });

  it('shows the crew’s photos and no one else’s', async () => {
    const { member } = await store.addCrew('Ana');
    await store.signInAs(member.id);
    const spot = await store.logSpot({ photo: photo(), point: at(4), spotNumber: await store.getCrewNumber() });
    await store.cleanSpot(spot.id, { photo: photo(), point: at(4) });
    await store.signInAs('admin');
    await store.labelSpot(spot.id, { buildingId: building });
    const h = await store.saveHandover(agreed());
    const look = async () => (await store.getJobSheetPreview(h.id)).spots.map((s) => [!!s.before, !!s.after]);
    expect((await look()).sort()).toEqual([[false, false], [true, true]]);
    clock.now = day(31);
    expect((await look()).flat()).toEqual([false, false, false, false]);
  });

  it('fills in the address and time from the building and a finished round', async () => {
    await store.saveBuilding({ id: building, address: '1 Sample St', contact: 'Call Kim', notes: 'Door code 9911' });
    const { member } = await store.addCrew('Ana');
    await store.signInAs(member.id);
    await store.startRound(building);
    clock.now = new Date(Date.parse(clock.now) + 35 * 60_000).toISOString();
    await store.finishRound();
    await store.signInAs('admin');
    const { token } = await store.makeHandoverLink((await store.saveHandover(agreed())).id);
    const sheet = await store.getJobSheet(token);
    expect(sheet).toMatchObject({ where: '1 Sample St', minutesPerVisit: 35, timed: true, visits: 1 });
    expect(JSON.stringify(sheet)).not.toMatch(/Kim|9911|Ana/);
  });

  it('is for admins, apart from the sheet itself', async () => {
    const h = await store.saveHandover(agreed());
    expect(await code(store.saveHandover({ ...agreed(), buildingId: 'nope' }))).toBe('not_found');
    expect(await code(store.saveHandover({ ...agreed(), company: '' }))).toBe('bad_label');
    await store.signInAs('res');
    for (const p of [() => store.listHandovers(), () => store.saveHandover(agreed()), () => store.setHandoverStatus(h.id, 'paid'), () => store.makeHandoverLink(h.id), () => store.endHandoverLink(h.id), () => store.deleteHandover(h.id), () => store.getJobSheetPreview(h.id)]) expect(await code(p())).toBe('forbidden');
  });
});
