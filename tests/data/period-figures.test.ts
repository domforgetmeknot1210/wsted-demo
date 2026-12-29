// The heat map page reads only the spots a period needs. Its figures must be the ones the whole database gives.
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalStore, WstedDB } from '@/lib/data/LocalStore';
import type { SeedData } from '@/lib/data/types';
import { computeHeatmap, computeMetrics } from '@/lib/rules/metrics';
import { generateSeed } from '@/lib/seed';

const NOW = '2026-12-08T15:00:00.000Z';
const NAME = 'period-figures';
const ago = (days: number) => new Date(Date.parse(NOW) - days * 864e5).toISOString();

// The sample spots, made real: samples are never counted. A few are tests and a few were taken off the map.
const seed = (now: string): SeedData => {
  const s = generateSeed({ now });
  const off = new Set(s.tags.filter((t, i) => i % 11 === 0 && t.status === 'open').map((t) => t.id));
  return {
    ...s,
    tags: s.tags.map((t, i) => ({ ...t, live: true, ...(i % 9 === 0 ? { test: true } : {}), ...(off.has(t.id) ? { status: 'rejected' as const } : {}) })),
    events: [...s.events, ...[...off].map((id) => ({ id: `rej-${id}`, subject: 'tag' as const, subjectId: id, from: 'open' as const, to: 'rejected' as const, actorId: 'admin', at: ago(0.01) }))],
  };
};

let store: LocalStore;
let db: WstedDB;
beforeAll(async () => {
  store = new LocalStore({ dbName: NAME, now: () => NOW, seed, sessionKey: NAME });
  await store.resetDemo(); await store.signInAs('admin');
  db = new WstedDB(NAME);
});
afterAll(async () => { db.close(); await store.destroy(); });

describe('figures for a period', () => {
  it.each([['a day', ago(1), NOW], ['a week', ago(7), NOW], ['two weeks', ago(14), NOW], ['an older day', ago(5), ago(4)], ['an empty time', ago(900), ago(899)]])('%s matches the whole database', async (_n, from, to) => {
    const period = { from, to };
    const [tags, events, zones, profiles] = [await db.tags.toArray(), await db.events.toArray(), await store.listZones(), await db.profiles.toArray()];
    const all = { tags, events, zones, profiles, period, now: NOW };
    const r = await store.heatmapReport('volume', period);
    expect(r.overall).toEqual(computeMetrics(all));
    for (const { zone, m } of r.byZone) expect(m).toEqual(computeMetrics({ ...all, zoneId: zone.id }));
    expect(r.cells).toEqual(computeHeatmap('volume', all));
    for (const layer of ['cleanups', 'median_minutes'] as const) expect(await store.heatmap(layer, period)).toEqual(computeHeatmap(layer, all));
  }, 30_000); // the stand-in for the browser's database is slow at looking up many spots
  it('the week has something to compare', async () => {
    const r = await store.heatmapReport('volume', { from: ago(7), to: NOW });
    expect(r.overall.reports).toBeGreaterThan(10);
    expect(r.overall.cleaned).toBeGreaterThan(10);
    expect(r.overall.openNow).toBeGreaterThan(0);
  });
});
