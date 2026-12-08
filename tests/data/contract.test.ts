// DataStore contract. Every store (LocalStore now, SupabaseStore in Phase 4) must pass these.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStore } from '@/lib/data/LocalStore';
import type { DataStore } from '@/lib/data/DataStore';
import type { SeedData } from '@/lib/data/types';
import { ZONES } from '@/lib/geo/williamsburg';
import { h3For } from '@/lib/rules/geo';
import { DataError } from '@/lib/data/errors';

const T0 = '2026-12-07T12:00:00.000Z';
const P = { lat: 40.7181, lng: -73.9571 }; // north-side
const NEAR = { lat: 40.71815, lng: -73.9571 }; // about 6 m away
const FAR = { lat: 40.7190, lng: -73.9571 }; // about 100 m away

const fixture = (): SeedData => ({
  zones: ZONES,
  profiles: [
    { id: 'admin', role: 'admin', displayName: 'Ada', reportCount: 0 },
    { id: 'res', role: 'resident', displayName: 'Rae', reportCount: 5 },
    { id: 'newbie', role: 'resident', displayName: 'Nia', reportCount: 0 },
    { id: 'con', role: 'contractor', displayName: 'Cal', zoneId: 'north-side', onShift: true, reportCount: 0 },
    { id: 'vol', role: 'volunteer', displayName: 'Val', volunteerRadiusM: 300, reportCount: 0 },
  ],
  dropoffs: [{ id: 'd1', name: 'N 7th St & Driggs Ave', point: P, zoneId: 'north-side', status: 'available' }],
  tags: [{
    id: 'old', point: { lat: 40.7175, lng: -73.9560 }, h3: h3For({ lat: 40.7175, lng: -73.9560 }), zoneId: 'north-side',
    status: 'open', reporterId: 'res', createdAt: '2026-12-07T04:00:00.000Z', duplicateCount: 0,
  }],
  events: [],
  dropoffLogs: [],
});

function makeStore(): { store: LocalStore; clock: { now: string } } {
  const clock = { now: T0 };
  const store = new LocalStore({ dbName: `test-${Math.random()}`, now: () => clock.now, seed: fixture, sessionKey: 'k' });
  return { store, clock };
}

const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as DataError).code; } };

describe('DataStore contract (LocalStore)', () => {
  let store: LocalStore; let clock: { now: string };
  beforeEach(async () => { ({ store, clock } = makeStore()); await store.resetDemo(); });
  afterEach(async () => { await store.destroy(); });

  it('signs in as a demo account', async () => {
    expect(await store.whoami()).toBeNull();
    expect((await store.signInAs('res')).role).toBe('resident');
    expect((await store.whoami())?.id).toBe('res');
  });

  it('R1: a known resident report opens and alerts the zone contractor', async () => {
    await store.signInAs('res');
    const t = await store.createTag({ point: P, size: 'large', surface: 'sidewalk' });
    expect(t.status).toBe('open');
    expect(t.zoneId).toBe('north-side');
    const ev = await store.listEvents();
    expect(ev.filter((e) => e.subjectId === t.id).map((e) => e.to)).toEqual(['reported', 'open']);
    await store.signInAs('con');
    expect((await store.listNotifications())[0]).toMatchObject({ type: 'new_tag', tagId: t.id });
  });

  it('A5: a new reporter waits in moderation and is hidden from the public map', async () => {
    await store.signInAs('newbie');
    const t = await store.createTag({ point: P });
    expect(t.status).toBe('reported');
    expect((await store.listPublicMap()).tags.find((x) => x.id === t.id)).toBeUndefined();
    await store.signInAs('admin');
    expect((await store.moderate(t.id, 'approve')).status).toBe('open');
  });

  it('refuses reports outside the demo area and over the rate limit', async () => {
    await store.signInAs('res');
    expect(await code(store.createTag({ point: { lat: 40.75, lng: -73.99 } }))).toBe('outside_area');
    for (let i = 0; i < 10; i++) await store.createTag({ point: { lat: 40.716 + i * 0.0003, lng: -73.955 } });
    expect(await code(store.createTag({ point: P }))).toBe('rate_limited');
  });

  it('R3: finds a duplicate within 15 m', async () => {
    await store.signInAs('res');
    const t = await store.createTag({ point: P });
    expect((await store.checkDuplicate(NEAR)).map((x) => x.id)).toContain(t.id);
    expect((await store.confirmDuplicate(t.id)).duplicateCount).toBe(1);
  });

  it('R4: the public map never carries a reporter or photo', async () => {
    const { tags } = await store.listPublicMap();
    for (const key of Object.keys(tags[0])) expect(['id', 'point', 'status', 'createdAt', 'cleanedAt']).toContain(key);
  });

  it('C4–C5: accept, arrive, confirm cleaned with the 25 m check; reporter told', async () => {
    await store.signInAs('res');
    const t = await store.createTag({ point: P });
    await store.signInAs('con');
    expect((await store.listQueue(P)).some((i) => i.tag?.id === t.id)).toBe(true);
    await store.assignTag(t.id, 'con');
    expect(await code(store.arrive(t.id, FAR))).toBe('too_far');
    await store.arrive(t.id, NEAR);
    const done = await store.confirmClean(t.id, undefined, NEAR);
    expect(done.status).toBe('cleaned');
    await store.signInAs('res');
    const mine = await store.listMyReports();
    expect(mine.find((r) => r.tag.id === t.id)?.minutesToClean).toBe(0);
    expect((await store.listNotifications())[0].type).toBe('tag_cleaned');
  });

  it('C6: closes a tag as not cleanable with a reason', async () => {
    await store.signInAs('con');
    await store.assignTag('old', 'con');
    const t = await store.closeNotCleanable('old', 'not_found');
    expect(t).toMatchObject({ status: 'not_cleanable', closedReason: 'not_found' });
  });

  it('V2: a volunteer claim holds 30 min, then releases', async () => {
    await store.signInAs('vol');
    const t = await store.claimTag('old');
    expect(t.claimedUntil).toBe('2026-12-07T12:30:00.000Z');
    await store.signInAs('con');
    expect(await code(store.assignTag('old', 'con'))).toBe('bad_transition');
    clock.now = '2026-12-07T12:31:00.000Z';
    expect(await store.runClaimExpiry()).toBe(1);
    expect((await store.listTags()).find((x) => x.id === 'old')?.status).toBe('open');
  });

  it('A2: only admins dispatch to someone else; contractors accept for themselves', async () => {
    await store.signInAs('res');
    expect(await code(store.assignTag('old', 'con'))).toBe('forbidden');
    await store.signInAs('admin');
    await store.assignTag('old', 'con');
    await store.signInAs('con');
    expect((await store.listNotifications())[0].type).toBe('tag_dispatched');
  });

  it('C3: overdue scan moves tags open past 6 h and alerts once, then every 2 h', async () => {
    expect(await store.runOverdueScan()).toBe(1); // 'old' opened at 04:00, now 12:00
    expect((await store.listTags()).find((x) => x.id === 'old')?.status).toBe('overdue');
    expect(await store.runOverdueScan()).toBe(0);
    clock.now = '2026-12-07T14:00:00.000Z';
    expect(await store.runOverdueScan()).toBe(1);
    await store.signInAs('con');
    expect((await store.listNotifications()).filter((n) => n.type === 'tag_overdue')).toHaveLength(2);
  });

  it('R6, C7: drop a bag, report full, contractor services it', async () => {
    await store.signInAs('res');
    expect(await code(store.logDrop('d1', FAR))).toBe('too_far');
    await store.logDrop('d1', NEAR, 2);
    expect((await store.reportFull('d1')).status).toBe('full');
    expect(await code(store.logDrop('d1', NEAR))).toBe('bad_transition');
    await store.signInAs('con');
    expect((await store.listQueue(P)).some((i) => i.kind === 'dropoff')).toBe(true);
    const d = await store.serviceDropoff('d1', undefined, 6, NEAR);
    expect(d.status).toBe('available');
    expect(d.lastServicedAt).toBe(T0);
    const stats = await store.neighborhoodStats({ from: '2026-12-07T00:00:00.000Z', to: '2026-12-08T00:00:00.000Z' });
    expect(stats.bagsDroppedOff).toBe(2);
  });

  it('A3, A4, A8: metrics, heat map and CSV come from the same records', async () => {
    const period = { from: '2026-12-07T00:00:00.000Z', to: '2026-12-08T00:00:00.000Z' };
    await store.signInAs('res');
    await store.createTag({ point: P });
    const m = await store.metrics(period);
    expect(m.reports).toBe(1); // the fixture tag has no 'reported' event; only the new one counts
    const cells = await store.heatmap('volume', period);
    expect(cells.reduce((s, c) => s + c.value, 0)).toBe(2);
    await store.signInAs('admin');
    const csv = await store.exportCsv(period);
    expect(csv.split('\n')).toHaveLength(3);
  });

  it('notifies subscribers of changes', async () => {
    const seen: string[] = [];
    const off = store.subscribe('tags', (m) => seen.push(m.channel));
    await store.signInAs('res');
    await store.createTag({ point: P });
    off();
    expect(seen.length).toBeGreaterThan(0);
  });
});

// Keeps the interface honest: LocalStore must satisfy DataStore.
const _typecheck: DataStore = makeStore().store;
void _typecheck;
