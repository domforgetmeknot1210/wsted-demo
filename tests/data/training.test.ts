// Training photos through the store: the browser build always, the shared build's Postgres when WSTED_TEST_PG_URL is set.
import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';
import { CoreStore, type CoreDeps } from '@/lib/data/CoreStore';
import { LocalStore } from '@/lib/data/LocalStore';
import { DataError } from '@/lib/data/errors';
import type { SeedData } from '@/lib/data/types';
import { ZONES } from '@/lib/geo/williamsburg';
import { PgDocDb } from '@/lib/server/PgDocDb';

const NOW = '2027-01-05T15:00:00.000Z';
const seed = (): SeedData => ({
  zones: ZONES, dropoffs: [], tags: [], events: [], dropoffLogs: [],
  profiles: [{ id: 'admin', role: 'admin', displayName: 'Ada', reportCount: 0 }, { id: 'res', role: 'resident', displayName: 'Rae', reportCount: 0 }],
});
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof DataError ? e.code : String(e); } };
const jpg = (text = 'x') => new Blob([text], { type: 'image/jpeg' });
const A = { size: 'small', cleaning: 'easy' } as const;
const B = { size: 'medium', cleaning: 'tricky' } as const;
const waste = () => ({ kind: 'waste', place: 'curb', wet: false, dark: false, inches: 6, pieces: 2, marker: 'plate', plain: jpg('plain'), markerPhoto: jpg('marker'), by: 'do', answer: A }) as const;

const PG_URL = process.env.WSTED_TEST_PG_URL;
const sql = PG_URL ? postgres(PG_URL, { max: 4, prepare: false, onnotice: () => {} }) : null;
afterAll(async () => { await sql?.end(); });
const memoryFiles = () => {
  const m = new Map<string, Blob>();
  return { m, put: async (p: string, b: Blob) => { m.set(p, b); }, signedUrl: async (p: string) => `memory://${p}`, remove: async (ps: string[]) => { ps.forEach((p) => m.delete(p)); }, storedBefore: async () => [...m.keys()] };
};
const residentFiles = memoryFiles();
const files = memoryFiles();
const pg = sql ? new PgDocDb(sql, residentFiles) : null;

type Make = (over?: Partial<CoreDeps>) => Promise<{ store: CoreStore; end: () => Promise<void> }>;
const builds: [string, Make][] = [
  ['browser', async () => {
    const local = new LocalStore({ dbName: `t-${Math.random()}`, now: () => NOW, seed, sessionKey: 't', sanitizePhoto: async (b) => b });
    return { store: local, end: () => local.destroy() };
  }],
  ...(pg ? [['Postgres', async (over) => {
    await pg.truncateAll(); files.m.clear(); residentFiles.m.clear();
    let actor: string | null = null;
    const store = new CoreStore({
      db: pg.db, now: () => NOW, seed, session: { get: () => actor, set: (id) => { actor = id; } }, keepLiveOnReset: true,
      sanitizePhoto: async (b) => b, storePhoto: (p) => pg.storePhoto(p), removePhotoFiles: (ps) => pg.removePhotoFiles(ps), trainingFiles: files, ...over,
    });
    return { store, end: async () => {} };
  }] as [string, Make]] : []),
];

describe.each(builds)('%s build', (name, make) => {
  let store: CoreStore;
  let end: () => Promise<void>;
  beforeEach(async () => { ({ store, end } = await make()); await store.resetDemo(); await store.signInAs('admin'); });
  afterEach(async () => { await end(); });

  it('saves a spot, hides the first answer, and settles when a second person agrees', async () => {
    const row = await store.addTraining(waste());
    expect(row).toMatchObject({ state: 'second', by: 'DO', ratings: [], shots: ['plain', 'marker'] });
    const [listed] = await store.listTraining();
    expect(JSON.stringify(listed)).not.toMatch(/small|easy|inches|pieces|\.jpg/);
    expect(await code(store.rateTraining(row.id, 'DO', A))).toBe('same_rater');
    expect(await code(store.settleTraining(row.id, A))).toBe('conflict');
    expect(await store.rateTraining(row.id, 'mj', A)).toMatchObject({ state: 'settled', answer: A, inches: 6 });
    expect(await code(store.rateTraining(row.id, 'XY', B))).toBe('conflict');
  });

  it('asks for one answer when they differ, and keeps both ratings', async () => {
    const { id } = await store.addTraining(waste());
    expect(await store.rateTraining(id, 'MJ', B)).toMatchObject({ state: 'differ' });
    const done = await store.settleTraining(id, { size: 'unsure', cleaning: 'easy' });
    expect(done).toMatchObject({ state: 'settled', answer: { size: 'unsure', cleaning: 'easy' } });
    expect(done.ratings.map((r) => r.size)).toEqual(['small', 'medium']);
  });

  it('lets one of two people rating at once win', async () => {
    const { id } = await store.addTraining(waste());
    const both = await Promise.all([code(store.rateTraining(id, 'MJ', A)), code(store.rateTraining(id, 'XY', B))]);
    expect(both.sort()).toEqual(['conflict', 'ok']);
  });

  it('never saves the same spot twice when a phone tries again', async () => {
    const requestId = crypto.randomUUID();
    const rows = await Promise.all([store.addTraining({ ...waste(), requestId }), store.addTraining({ ...waste(), requestId })]);
    rows.push(await store.addTraining({ ...waste(), requestId }));
    expect(new Set(rows.map((r) => r.id)).size).toBe(1);
    expect(await store.listTraining()).toHaveLength(1);
    expect(await store.getTrainingPhotos(rows[0].id)).toHaveLength(2);
    if (name === 'Postgres') expect(files.m.size).toBe(2); // the losing try took its own files away, not the saved ones
  });

  it('refuses a spot with something missing, and saves nothing', async () => {
    for (const bad of [{ inches: undefined }, { by: '' }, { answer: undefined }, { marker: undefined }, { markerPhoto: undefined }]) {
      expect(await code(store.addTraining({ ...waste(), ...bad } as never))).toBe('bad_training');
    }
    expect(await code(store.addTraining({ ...waste(), plain: undefined } as never))).toBe('bad_photo');
    expect(await store.listTraining()).toEqual([]);
    expect(files.m.size).toBe(0);
  });

  it('leaves the map, the spots, the counts, the events and Reset demo alone', async () => {
    const period = { from: '2026-01-01T00:00:00.000Z', to: '2028-01-01T00:00:00.000Z' };
    const counts = async () => JSON.stringify([await store.listTags(), await store.listEvents(period), await store.metrics(period), await store.exportCsv(period), await store.listPublicMap()]);
    const before = await counts();
    const { id } = await store.addTraining(waste());
    await store.rateTraining(id, 'MJ', A);
    await store.splitTraining();
    expect(await counts()).toBe(before);
    await store.resetDemo();
    expect(await store.listTraining()).toHaveLength(1);
  });

  it('splits once and leaves a split photo where it is', async () => {
    for (let i = 0; i < 4; i++) await store.addTraining({ kind: 'no_waste', wet: false, dark: false, plain: jpg(), by: 'DO' });
    await store.addTraining(waste()); // not settled
    const n = await store.splitTraining();
    expect(n.tuning + n.final).toBe(4);
    const sets = (await store.listTraining()).map((r) => [r.id, r.set]);
    expect(await store.splitTraining()).toEqual({ tuning: 0, final: 0 });
    expect((await store.listTraining()).map((r) => [r.id, r.set])).toEqual(sets);
  });

  it('deletes the photos with the spot', async () => {
    const { id } = await store.addTraining(waste());
    await store.deleteTraining(id);
    expect(await store.listTraining()).toEqual([]);
    expect(files.m.size).toBe(0);
    expect(await code(store.getTrainingPhotos(id))).toBe('not_found');
  });

  it('is closed to residents', async () => {
    const { id } = await store.addTraining(waste());
    await store.signInAs('res');
    for (const p of [() => store.listTraining(), () => store.getTrainingPhotos(id), () => store.addTraining(waste()), () => store.rateTraining(id, 'MJ', A), () => store.settleTraining(id, A), () => store.splitTraining(), () => store.deleteTraining(id)]) {
      expect(await code(p())).toBe('forbidden');
    }
  });
});

describe.skipIf(!pg)('shared build only', () => {
  it('keeps photos out of reach of the daily clean-up, and out of the residents\' storage', async () => {
    const { store } = await builds[1][1]();
    await store.resetDemo(); await store.signInAs('admin');
    const { id } = await store.addTraining(waste());
    expect(residentFiles.m.size).toBe(0);
    await pg!.deletePhotosBefore('2099-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z');
    await pg!.deleteFilesBefore('2099-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z');
    expect(files.m.size).toBe(2);
    const [row] = await sql!`select data::text as t from wsted_training where id = ${id}`;
    expect(row.t).not.toMatch(/"(lat|lng|blob|point)"/);
    expect((await store.getTrainingPhotos(id)).map((p) => p.url)).toEqual([expect.stringMatching(/^memory:/), expect.stringMatching(/^memory:/)]);
  });

  it('saves nothing from a preview, and leaves no file when the database fails', async () => {
    const preview = (await builds[1][1]({ testBuild: true })).store;
    await preview.resetDemo(); await preview.signInAs('admin');
    expect(await code(preview.addTraining(waste()))).toBe('not_implemented');
    // Nor may it change what the live app saved.
    const live = (await builds[1][1]()).store;
    await live.resetDemo(); await live.signInAs('admin');
    const { id } = await live.addTraining(waste());
    const other = new CoreStore({ db: pg!.db, session: { get: () => 'admin', set: () => {} }, sanitizePhoto: async (b) => b, trainingFiles: files, testBuild: true });
    for (const p of [() => other.rateTraining(id, 'MJ', A), () => other.settleTraining(id, A), () => other.splitTraining(), () => other.deleteTraining(id)]) expect(await code(p())).toBe('not_implemented');
    expect(await live.listTraining()).toMatchObject([{ id, state: 'second' }]);
    const { store } = await builds[1][1]();
    await store.resetDemo(); await store.signInAs('admin');
    const add = vi.spyOn(pg!.db.training, 'add').mockRejectedValueOnce(new Error('down'));
    expect(await code(store.addTraining(waste()))).toContain('down');
    expect(files.m.size).toBe(0);
    add.mockRestore();
  });
});
