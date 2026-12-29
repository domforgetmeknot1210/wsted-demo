// The crew's Log and Clean, through the store. The browser build always; the shared
// build's Postgres when WSTED_TEST_PG_URL is set.
import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { CoreStore } from '@/lib/data/CoreStore';
import { LocalStore } from '@/lib/data/LocalStore';
import { DataError } from '@/lib/data/errors';
import type { SeedData } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { ZONES } from '@/lib/geo/williamsburg';
import { PgDocDb } from '@/lib/server/PgDocDb';

const T0 = '2027-01-05T15:00:00.000Z';
const P = { lat: 40.7181, lng: -73.9571 };
const at = (i: number) => ({ lat: P.lat + i * 0.0005, lng: P.lng });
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
    const store = new LocalStore({ dbName: `crew-${Math.random()}`, now: () => clock.now, seed, sessionKey: 'b', sanitizePhoto: async (b) => b });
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
  let ana: { id: string; code: string };
  let ben: { id: string; code: string };
  beforeEach(async () => {
    clock.now = T0;
    ({ store, end } = await make(clock));
    await store.resetDemo();
    await store.signInAs('admin');
    const add = async (n: string) => { const { member, code: c } = await store.addCrew(n); return { id: member.id, code: c }; };
    ana = await add('Ana'); ben = await add('Ben');
    await store.enterCrewCode(ana.code);
  });
  afterEach(() => end());
  const log = async (i: number, extra: object = {}) => store.logSpot({ photo: photo(), point: at(i), spotNumber: await store.getCrewNumber(), ...extra });
  const clean = (id: string, i: number, extra: object = {}) => store.cleanSpot(id, { photo: photo(), point: at(i), ...extra });
  const as = (who: { id: string } | string) => store.signInAs(typeof who === 'string' ? who : who.id);

  it('one person logs five spots and another cleans them, with both names and both photos', async () => {
    const spots = [];
    for (const i of [0, 1, 2, 3, 4]) spots.push(await log(i));
    expect(spots.map((s) => s.spotNumber)).toEqual([1, 2, 3, 4, 5]);
    await store.enterCrewCode(ben.code);
    const list = await store.listCrewSpots();
    expect(list).toHaveLength(5);
    expect(list.every((s) => s.loggedBy === 'Ana')).toBe(true);
    clock.now = '2027-01-05T16:00:00.000Z';
    for (const [i, s] of spots.entries()) await clean(s.id, i);
    expect(await store.listCrewSpots()).toEqual([]);
    await as('admin');
    for (const s of spots) {
      expect((await store.listPhotos({ tagId: s.id })).map((p) => p.kind).sort()).toEqual(['after', 'before']);
      expect(await store.getTag(s.id)).toMatchObject({ status: 'cleaned', reporterId: ana.id });
    }
    const events = await store.listEvents();
    expect(events.filter((e) => e.to === 'cleaned').map((e) => e.actorId)).toEqual(Array(5).fill(ben.id));
  });

  it('needs no approval, and is on the public map at once without its number', async () => {
    const s = await log(0);
    await as('res');
    const map = await store.listPublicMap();
    expect(JSON.stringify(map)).toContain(s.id);
    expect(JSON.stringify(map)).not.toMatch(/spotNumber|Ana/);
  });

  it('two people at once never get the same number', async () => {
    expect(await store.getCrewNumber()).toBe(1);
    expect(await store.getCrewNumber()).toBe(1);
    await as(ben);
    expect(await store.getCrewNumber()).toBe(2);
    expect(await code(store.logSpot({ photo: photo(), point: at(0), spotNumber: 2 }))).toBe('ok');
    expect(await store.getCrewNumber()).toBe(3);
    expect(await code(store.logSpot({ photo: photo(), point: at(1), spotNumber: 2 }))).toBe('number_taken');
  });

  it('a photo sent twice makes one spot', async () => {
    const requestId = crypto.randomUUID();
    const n = await store.getCrewNumber();
    const send = () => store.logSpot({ photo: photo(), point: at(0), spotNumber: n, requestId });
    const [a, b] = [await send(), await send()];
    expect(b).toEqual(a);
    expect(await store.listCrewSpots()).toHaveLength(1);
    await as(ben);
    expect(await code(send())).toBe('conflict');
  });

  it('stops at the crew’s own hourly limit, and opens again after the hour', async () => {
    for (let i = 0; i < RULES.crewReportsPerHour; i++) await log(i % 5);
    expect(await code(log(0))).toBe('rate_limited');
    clock.now = '2027-01-05T16:01:00.000Z';
    expect(await code(log(0))).toBe('ok');
  });

  it('has no limit of 10 an hour, and refuses what is not a spot', async () => {
    for (let i = 0; i < 12; i++) await log(i % 5);
    expect(await store.listCrewSpots()).toHaveLength(12);
    expect(await code(log(0, { point: { lat: 40.6, lng: -73.9 } }))).toBe('outside_area');
    expect(await code(log(0, { photo: undefined }))).toBe('bad_photo');
    expect(await code(log(0, { spotNumber: 0 }))).toBe('bad_label');
    expect(await store.listCrewSpots()).toHaveLength(12);
  });

  it('a resident’s spot gets its number when the crew cleans it', async () => {
    await as('res');
    const { id } = await store.createTag({ photo: photo(), point: at(2) });
    await store.enterCrewCode(ben.code);
    expect((await store.listCrewSpots())[0]).not.toHaveProperty('reporterId');
    expect((await store.listCrewSpots())[0].loggedBy).toBeUndefined();
    expect(await code(clean(id, 2))).toBe('bad_label');
    await clean(id, 2, { spotNumber: await store.getCrewNumber() });
    expect(await store.getCrewNumber()).toBe(2);
    await as('admin');
    expect(await store.getTag(id)).toMatchObject({ status: 'cleaned', spotNumber: 1 });
  });

  it('cleaning is checked against the place, unless the person says the phone is wrong', async () => {
    const s = await log(0);
    expect(await code(clean(s.id, 4))).toBe('too_far');
    expect(await store.listCrewSpots()).toHaveLength(1);
    await clean(s.id, 4, { locationWrong: true });
    await as('admin');
    expect((await store.listEvents()).find((e) => e.to === 'cleaned')?.meta).toMatchObject({ locationDisputed: true });
  });

  it('a second send of the same clean is fine; someone else’s is told it is closed', async () => {
    const s = await log(0);
    await clean(s.id, 0);
    expect(await code(clean(s.id, 0))).toBe('ok');
    await as('admin');
    expect((await store.listPhotos({ tagId: s.id })).filter((p) => p.kind === 'after')).toHaveLength(1);
    await as(ben);
    expect(await code(clean(s.id, 0))).toBe('bad_transition');
  });

  it('a spot that is gone leaves the list and does not count as cleaned', async () => {
    const s = await log(0);
    await store.closeSpot(s.id, 'not_found');
    expect(await store.listCrewSpots()).toEqual([]);
    await as('admin');
    expect(await store.getTag(s.id)).toMatchObject({ status: 'not_cleanable', closedReason: 'not_found' });
  });

  it('removing a person closes everything to them; what they did keeps their name', async () => {
    const s = await log(0);
    await as('admin');
    await store.removeCrew(ana.id);
    expect((await store.listCrew()).map((c) => c.name)).toEqual(['Ben']);
    expect(await code(store.enterCrewCode(ana.code))).toBe('passcode_wrong');
    await as(ana);
    expect(await store.getCrewMember()).toBeNull();
    for (const p of [() => store.getCrewNumber(), () => store.listCrewSpots(), () => store.closeSpot(s.id, 'not_found'), () => clean(s.id, 0)]) expect(await code(p())).toBe('forbidden');
    await as(ben);
    expect((await store.listCrewSpots())[0].loggedBy).toBe('Ana');
  });

  it('a new code replaces the old one, and only an admin manages the crew', async () => {
    expect(await code(store.addCrew('Cy'))).toBe('forbidden');
    expect(await code(store.listCrew())).toBe('forbidden');
    await as('admin');
    expect(await code(store.addCrew(' ana '))).toBe('conflict');
    const { code: fresh } = await store.renewCrewCode(ana.id);
    expect(await code(store.enterCrewCode(ana.code))).toBe('passcode_wrong');
    expect(await code(store.enterCrewCode(fresh))).toBe('ok');
    await as('admin');
    expect(JSON.stringify(await store.listCrew())).not.toMatch(/codeHash/);
  });

  // Only here: requests to the shared build run side by side.
  it.runIf(name === 'Postgres')('ten people asking at the same moment get ten numbers', async () => {
    await as('admin');
    const people = await Promise.all(Array.from({ length: 10 }, async (_, i) => (await store.addCrew(`P${i}`)).member.id));
    expect(await store.listCrew()).toHaveLength(12);
    const phone = (id: string) => new CoreStore({ db: pg!.db, now: () => clock.now, seed, session: { get: () => id, set: () => {} }, sanitizePhoto: async (b) => b });
    const numbers = await Promise.all(people.map((id) => phone(id).getCrewNumber()));
    expect(new Set(numbers).size).toBe(10);
  });
});
