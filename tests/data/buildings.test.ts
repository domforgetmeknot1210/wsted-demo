// Spot numbers, buildings, after photos and the building report, through the store. The browser build always; the shared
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
  beforeEach(async () => {
    clock.now = T0;
    ({ store, end } = await make(clock));
    await store.resetDemo();
    await store.signInAs('res');
    ids = [];
    for (const i of [0, 1, 2]) ids.push((await store.createTag({ photo: photo(), point: at(i) })).id);
    await store.signInAs('admin');
  });
  afterEach(() => end());

  it('keeps a list of buildings, renames one, and refuses a second with the same name', async () => {
    const b = await store.saveBuilding({ name: ' Building  B ' });
    const a = await store.saveBuilding({ name: 'Building A' });
    expect(await store.listBuildings()).toEqual([a, { id: b.id, name: 'Building B' }]);
    expect(await code(store.saveBuilding({ name: 'building a' }))).toBe('conflict');
    expect(await code(store.saveBuilding({ name: '  ' }))).toBe('bad_label');
    expect(await code(store.saveBuilding({ id: 'nope', name: 'X' }))).toBe('not_found');
    expect(await store.saveBuilding({ id: a.id, name: 'building A' })).toEqual({ id: a.id, name: 'building A' });
    expect(await store.listBuildings()).toHaveLength(2);
    // The list shares a table with the test spots switch; neither disturbs the other.
    await store.setTestSpots(true);
    expect(await store.listBuildings()).toHaveLength(2);
    expect((await store.getTestSpots()).shown).toBe(true);
  });

  it('labels a spot, changes one label at a time, and takes them off', async () => {
    const a = await store.saveBuilding({ name: 'Building A' });
    expect(await store.labelSpot(ids[0], { spotNumber: 1, buildingId: a.id })).toMatchObject({ spotNumber: 1, buildingId: a.id, status: 'open' });
    expect(await store.labelSpot(ids[0], { spotNumber: 2 })).toMatchObject({ spotNumber: 2, buildingId: a.id });
    expect(await store.labelSpot(ids[0], { buildingId: null })).not.toHaveProperty('buildingId');
    expect(await store.labelSpot(ids[0], { spotNumber: null })).not.toHaveProperty('spotNumber');
    expect(await code(store.labelSpot(ids[0], { spotNumber: 0 }))).toBe('bad_label');
    expect(await code(store.labelSpot(ids[0], { buildingId: 'nope' }))).toBe('not_found');
  });

  it('refuses a number that is on another spot there, until that one is cleaned', async () => {
    const a = await store.saveBuilding({ name: 'Building A' });
    await store.labelSpot(ids[0], { spotNumber: 7, buildingId: a.id });
    expect(await code(store.labelSpot(ids[1], { spotNumber: 7, buildingId: a.id }))).toBe('number_taken');
    expect((await store.getTag(ids[1])).buildingId).toBeUndefined();
    await store.markCleaned(ids[0]);
    expect(await code(store.labelSpot(ids[1], { spotNumber: 7, buildingId: a.id }))).toBe('ok');
    expect(await code(store.labelSpot(ids[0], { spotNumber: 7 }))).toBe('ok'); // a cleaned spot can still be corrected
    await store.moderate(ids[2], 'reject');
    expect(await code(store.labelSpot(ids[2], { spotNumber: 9 }))).toBe('bad_transition');
  });

  it('never tells a resident the number, the building or the list', async () => {
    const a = await store.saveBuilding({ name: 'Building A' });
    await store.labelSpot(ids[0], { spotNumber: 1, buildingId: a.id });
    await store.signInAs('res');
    const seen = JSON.stringify([await store.getTag(ids[0]), await store.listMyReports(), await store.listPublicMap(), await store.checkDuplicate(P), await store.confirmDuplicate(ids[0])]);
    expect(seen).not.toMatch(/spotNumber|buildingId/);
    expect(seen).not.toContain(a.id);
    for (const p of [() => store.listBuildings(), () => store.saveBuilding({ name: 'X' }), () => store.labelSpot(ids[0], { spotNumber: 3 }), () => store.getBuildingReport(a.id, '2027-01')]) expect(await code(p())).toBe('forbidden');
  });

  it('saves the after photo with the cleanup, and says so in the history', async () => {
    await store.markCleaned(ids[0], { photo: photo(), point: at(0) });
    expect((await store.listPhotos({ tagId: ids[0] })).map((p) => p.kind).sort()).toEqual(['after', 'before']);
    const meta = async (id: string) => (await store.listEvents()).find((e) => e.subjectId === id && e.to === 'cleaned')!.meta;
    expect(await meta(ids[0])).toEqual({ byAdmin: true, afterPhoto: true, distanceM: 0 });
    await store.markCleaned(ids[1], { photo: photo(), point: at(9) }); // far away: kept, and flagged
    expect(await meta(ids[1])).toMatchObject({ afterPhoto: true, locationDisputed: true });
    await store.markCleaned(ids[2]);
    expect(await meta(ids[2])).toEqual({ byAdmin: true });
  });

  it('leaves no photo behind when the spot was closed already, and refuses something that is not a photo', async () => {
    await store.markCleaned(ids[0]);
    const before = files.size;
    expect(await code(store.markCleaned(ids[0], { photo: photo() }))).toBe('bad_transition');
    expect((await store.listPhotos({ tagId: ids[0] })).map((p) => p.kind)).toEqual(['before']);
    if (name === 'Postgres') expect(files.size).toBe(before);
    expect(await code(store.markCleaned(ids[1], { photo: 'x' } as never))).toBe('bad_photo');
    expect((await store.getTag(ids[1])).status).toBe('open');
  });

  it('reports one building for one month, and adds both labels to the CSV', async () => {
    const a = await store.saveBuilding({ name: 'Building A' });
    const b = await store.saveBuilding({ name: '=Building B' });
    await store.labelSpot(ids[0], { spotNumber: 1, buildingId: a.id });
    await store.labelSpot(ids[1], { spotNumber: 2, buildingId: a.id });
    await store.labelSpot(ids[2], { buildingId: b.id });
    clock.now = '2027-01-05T16:00:00.000Z';
    await store.markCleaned(ids[0], { photo: photo() });
    const r = await store.getBuildingReport(a.id, '2027-01');
    expect(r).toMatchObject({ building: a, logged: 2, cleaned: 1, stillThere: 1, withAfterPhoto: 1, medianMinutesToClean: 60 });
    expect((await store.getBuildingReport(a.id, '2027-01-04')).rows).toHaveLength(r.rows.length);
    expect((await store.getBuildingReport(a.id, '2026-12')).rows).toEqual([]);
    expect(await code(store.getBuildingReport(a.id, '2027-01-05'))).toBe('bad_label'); // a Tuesday
    expect(await code(store.getBuildingReport('nope', '2027-01'))).toBe('not_found');
    expect(await code(store.getBuildingReport(a.id, 'January'))).toBe('bad_label');
    const [head, ...rows] = (await store.exportCsv({ from: '2027-01-01', to: '2027-02-01' })).split('\n');
    expect(head).toMatch(/,test,spot_number,building$/);
    expect(rows.find((x) => x.includes(ids[0]))).toMatch(/,no,1,Building A$/);
    expect(rows.find((x) => x.includes(ids[2]))).toMatch(/,no,,'=Building B$/); // never read as a formula
  });
});
