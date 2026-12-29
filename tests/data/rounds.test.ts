// Rounds at a building, its details, and keeping it off the public map, through the store. The browser build always; the shared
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
    const store = new LocalStore({ dbName: `rounds-${Math.random()}`, now: () => clock.now, seed, sessionKey: 'b', sanitizePhoto: async (b) => b });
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

  const building = async (input: object) => { await as('admin'); const b = await store.saveBuilding(input); await as(ana); return b; };
  const tag = async (id: string) => { await as('admin'); const [t] = await store.listTags({ ids: [id] }); return t; };
  const HOUR = '2027-01-05T16:00:00.000Z';

  it('records an hour at one building, and the spots join it', async () => {
    const a = await building({ name: 'Sample House', contact: 'Sam', notes: 'Side gate' });
    expect(await store.getCrewRounds()).toEqual({ buildings: [{ id: a.id, name: 'Sample House' }], open: null }); // no contact or notes
    const r = await store.startRound(a.id);
    expect(await store.startRound(a.id)).toEqual(r); // pressed twice
    const inRound = await log(0, { roundId: r.id });
    const outside = await log(1);
    clock.now = HOUR;
    expect(await store.finishRound()).toEqual({ ...r, finishedAt: HOUR });
    expect(await store.finishRound()).toBeNull();
    expect((await store.getCrewRounds()).open).toBeNull();
    expect((await tag(inRound.id)).buildingId).toBe(a.id);
    expect(await tag(outside.id)).not.toHaveProperty('buildingId');
  });

  it('a photo sent late joins the round it was taken in, not the next one', async () => {
    const a = await building({ name: 'A' });
    const b = await building({ name: 'B' });
    const first = await store.startRound(a.id);
    expect(await code(store.startRound(b.id))).toBe('conflict');
    await store.finishRound();
    const second = await store.startRound(b.id);
    const late = await log(0, { roundId: first.id });
    await as(ben);
    const notMine = await log(1, { roundId: second.id });
    expect((await tag(late.id)).buildingId).toBe(a.id);
    expect(await tag(notMine.id)).not.toHaveProperty('buildingId');
  });

  it('a neighbor’s spot cleaned in a round joins the building, and a label already there stays', async () => {
    const a = await building({ name: 'A' });
    const b = await building({ name: 'B' });
    await as('res');
    const ids = [];
    for (const i of [0, 1]) ids.push((await store.createTag({ photo: photo(), point: at(i) })).id);
    await as('admin');
    await store.labelSpot(ids[1], { buildingId: b.id });
    await as(ana);
    const r = await store.startRound(a.id);
    for (const i of [0, 1]) await clean(ids[i], i, { spotNumber: await store.getCrewNumber(), roundId: r.id });
    expect((await tag(ids[0])).buildingId).toBe(a.id);
    expect((await tag(ids[1])).buildingId).toBe(b.id);
  });

  it('a round left open too long takes no more spots, and makes way for the next', async () => {
    const a = await building({ name: 'A' });
    const b = await building({ name: 'B' });
    const r = await store.startRound(a.id);
    clock.now = '2027-01-06T15:00:00.000Z';
    const s = await log(0, { roundId: r.id });
    expect((await store.startRound(b.id)).buildingId).toBe(b.id);
    expect((await store.getCrewRounds()).open?.buildingId).toBe(b.id);
    expect(await tag(s.id)).not.toHaveProperty('buildingId');
  });

  it('a building’s spots are off the public map until an admin turns it on', async () => {
    const a = await building({ name: 'A' });
    const r = await store.startRound(a.id);
    const s = await log(0, { roundId: r.id });
    const shown = async () => { await as('res'); return [(await store.listPublicMap()).tags.map((t) => t.id), (await store.checkDuplicate(at(0))).map((t) => t.id)]; };
    expect(await shown()).toEqual([[], []]);
    await building({ id: a.id, onPublicMap: true });
    expect(await shown()).toEqual([[s.id], [s.id]]);
    await building({ id: a.id, onPublicMap: false });
    expect(await shown()).toEqual([[], []]);
    // The neighbor who reported one still sees it.
    const mine = (await store.createTag({ photo: photo(), point: at(3) })).id;
    await as('admin');
    await store.labelSpot(mine, { buildingId: a.id });
    expect(await shown()).toEqual([[mine], []]);
  });

  it('only the crew starts a round, and only at a building on the list', async () => {
    expect(await code(store.startRound('nope'))).toBe('not_found');
    for (const who of ['res', 'admin']) {
      await as(who);
      for (const call of [() => store.getCrewRounds(), () => store.startRound('x'), () => store.finishRound()]) expect(await code(call())).toBe('forbidden');
    }
  });
});
