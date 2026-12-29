// DataStore contract. Every build must pass these: the browser build (IndexedDB) always, and the shared build
// (the same logic over Postgres) when WSTED_TEST_PG_URL points at a database, e.g. the local Supabase stack.
import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { LocalStore } from '@/lib/data/LocalStore';
import { CoreStore } from '@/lib/data/CoreStore';
import { PgDocDb, type PhotoFiles } from '@/lib/server/PgDocDb';
import type { DataStore } from '@/lib/data/DataStore';
import type { SeedData } from '@/lib/data/types';
import { ZONES } from '@/lib/geo/williamsburg';
import { h3For } from '@/lib/rules/geo';
import { needsCheck } from '@/lib/rules/checks';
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

interface Harness {
  store: CoreStore;
  clock: { now: string };
  /** A second tab or device on the same data, signed in separately. */
  sibling(): CoreStore;
  cleanup(): Promise<void>;
}

function makeLocal(): Harness {
  const clock = { now: T0 };
  const dbName = `test-${Math.random()}`;
  const store = new LocalStore({ dbName, now: () => clock.now, seed: fixture, sessionKey: 'k' });
  const siblings: LocalStore[] = [];
  return {
    store, clock,
    sibling: () => { const o = new LocalStore({ dbName, now: () => clock.now, seed: fixture, sessionKey: 'k2' }); siblings.push(o); return o; },
    cleanup: async () => { await Promise.all(siblings.map((o) => o.close())); await store.destroy(); },
  };
}

const PG_URL = process.env.WSTED_TEST_PG_URL;
const memoryFiles = (): PhotoFiles => {
  const files = new Map<string, Blob>();
  return {
    put: async (path, blob) => { files.set(path, blob); },
    signedUrl: async (path) => `memory://${path}`,
    remove: async (paths) => { paths.forEach((x) => files.delete(x)); },
    storedBefore: async () => [],
  };
};
// Same connection settings as the hosted build (the Supabase pooler does not allow prepared statements).
const pgSql = PG_URL ? postgres(PG_URL, { max: 4, prepare: false, onnotice: () => {} }) : null;
const pg = pgSql ? new PgDocDb(pgSql, memoryFiles()) : null;

async function makePg(): Promise<Harness> {
  const clock = { now: T0 };
  await pg!.truncateAll();
  const core = () => {
    let actor: string | null = null;
    return new CoreStore({ db: pg!.db, now: () => clock.now, seed: fixture, session: { get: () => actor, set: (id) => { actor = id; } } });
  };
  return { store: core(), clock, sibling: core, cleanup: async () => {} };
}

const BUILDS: { name: string; make: () => Harness | Promise<Harness> }[] = [
  { name: 'LocalStore', make: makeLocal },
  ...(pg ? [{ name: 'Postgres', make: makePg }] : []),
];
afterAll(async () => { await pgSql?.end(); });

const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as DataError).code; } };

describe.each(BUILDS)('DataStore contract ($name)', ({ make }) => {
  let h: Harness; let store: CoreStore; let clock: { now: string };
  beforeEach(async () => { h = await make(); ({ store, clock } = h); await store.resetDemo(); });
  afterEach(async () => { await h.cleanup(); });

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
    await store.signInAs('admin');
    const ev = await store.listEvents();
    expect(ev.filter((e) => e.subjectId === t.id).map((e) => e.to)).toEqual(['reported', 'open']);
    await store.signInAs('con');
    expect((await store.listNotifications())[0]).toMatchObject({ type: 'new_tag', tagId: t.id });
  });

  it('A5: a new spot shows right away, and an admin checks it after', async () => {
    await store.signInAs('newbie');
    const t = await store.createTag({ point: P });
    expect(t.status).toBe('open');
    expect((await store.listPublicMap()).tags.find((x) => x.id === t.id)).toBeDefined();
    expect(needsCheck(t)).toBe(true);
    await store.signInAs('admin');
    clock.now = '2026-12-07T12:05:00.000Z';
    const ok = await store.moderate(t.id, 'approve');
    expect(ok).toMatchObject({ status: 'open', checkedAt: clock.now });
    expect(needsCheck(ok)).toBe(false);
  });

  it('A5: a rejected spot comes off the map, even one that turned overdue, and cannot be approved after', async () => {
    await store.signInAs('newbie');
    const t = await store.createTag({ point: P });
    clock.now = '2026-12-07T19:00:00.000Z';
    await store.runOverdueScan();
    await store.signInAs('admin');
    expect((await store.getTag(t.id)).status).toBe('overdue');
    expect((await store.moderate(t.id, 'reject')).status).toBe('rejected');
    expect((await store.listPublicMap()).tags.find((x) => x.id === t.id)).toBeUndefined();
    expect(await code(store.moderate(t.id, 'approve'))).toBe('bad_transition');
    expect(await code(store.markCleaned(t.id))).toBe('bad_transition');
  });

  it('A2: an admin marks a spot still there, then cleaned; the map and the reporter hear about it', async () => {
    await store.signInAs('res');
    const t = await store.createTag({ point: P });
    await store.signInAs('admin');
    clock.now = '2026-12-07T13:00:00.000Z';
    expect(await store.markStillThere(t.id)).toMatchObject({ status: 'open', stillThereAt: clock.now, checkedAt: clock.now });
    expect((await store.listPublicMap()).tags.find((x) => x.id === t.id)?.stillThereAt).toBe(clock.now);
    clock.now = '2026-12-07T14:00:00.000Z';
    expect(await store.markCleaned(t.id)).toMatchObject({ status: 'cleaned', cleanedAt: clock.now });
    expect((await store.listEvents()).filter((e) => e.subjectId === t.id).map((e) => e.to)).toEqual(['reported', 'open', 'cleaned']);
    expect(await code(store.markStillThere(t.id))).toBe('bad_transition');
    await store.signInAs('res');
    expect((await store.listMyReports()).find((r) => r.tag.id === t.id)?.minutesToClean).toBe(120);
    expect((await store.listNotifications())[0]).toMatchObject({ type: 'tag_cleaned', tagId: t.id });
  });

  it('only an admin can approve, reject, or mark a spot cleaned or still there', async () => {
    for (const who of ['res', 'con', 'vol']) {
      await store.signInAs(who);
      for (const act of [() => store.moderate('old', 'approve'), () => store.moderate('old', 'reject'), () => store.markCleaned('old'), () => store.markStillThere('old')]) expect(await code(act())).toBe('forbidden');
    }
  });

  it('takes a report in Greenpoint without storing a new zone', async () => {
    await store.signInAs('res');
    const t = await store.createTag({ point: { lat: 40.7298, lng: -73.9565 } });
    expect(t.zoneId).toBe('greenpoint');
    expect((await store.listZones()).map((z) => z.name)).toContain('Greenpoint');
    await store.signInAs('admin');
    expect((await store.metrics({ from: '2000-01-01T00:00:00.000Z', to: '2100-01-01T00:00:00.000Z' }, { zoneId: 'greenpoint' })).reports).toBe(1);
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
    expect((await store.confirmDuplicate(t.id)).duplicateCount).toBe(0); // their own report
    await store.signInAs('newbie');
    expect((await store.confirmDuplicate(t.id)).duplicateCount).toBe(1);
    expect((await store.confirmDuplicate(t.id)).duplicateCount).toBe(1); // once per phone
  });

  it('R4: the public map never carries a reporter or photo', async () => {
    await store.signInAs('res');
    await store.createTag({ point: P, size: 'large', surface: 'sidewalk' });
    const { tags } = await store.listPublicMap();
    for (const key of Object.keys(tags[0])) expect(['id', 'point', 'status', 'createdAt', 'cleanedAt', 'stillThereAt', 'size', 'steerClear', 'test']).toContain(key);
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

  it('C5: a wrong phone location can be overridden, is flagged for admins, and needs an after photo', async () => {
    await store.signInAs('con');
    await store.assignTag('old', 'con');
    expect(await code(store.arrive('old', FAR))).toBe('too_far');
    expect(await code(store.arrive('old', FAR, { locationWrong: 'yes' as unknown as boolean }))).toBe('too_far');
    expect(await store.arrive('old', FAR, { locationWrong: true })).toMatchObject({ status: 'on_site', locationDisputed: true });
    expect(await code(store.confirmClean('old', undefined, FAR))).toBe('bad_photo');
    await store.signInAs('admin');
    const arrived = (await store.listEvents()).find((e) => e.subjectId === 'old' && e.to === 'on_site');
    expect(arrived?.meta).toMatchObject({ locationDisputed: true });
    expect(arrived?.meta?.distanceM).toBeGreaterThan(25);
    // The public map still carries only the public fields.
    expect((await store.listPublicMap()).tags.every((t) => !('locationDisputed' in t))).toBe(true);
  });

  it('C5: only the assignee can override, and nothing is flagged when the phone is in range', async () => {
    await store.signInAs('con');
    await store.assignTag('old', 'con');
    await store.signInAs('vol');
    expect(await code(store.arrive('old', FAR, { locationWrong: true }))).toBe('forbidden');
    await store.signInAs('con');
    expect((await store.arrive('old', { lat: 40.7175, lng: -73.9560 }, { locationWrong: true })).locationDisputed).toBeUndefined();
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
    await store.signInAs('admin');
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
    await store.signInAs('admin');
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
    await store.signInAs('admin');
    const logs = await store.listDropoffLogs({ dropoffId: 'd1' });
    expect(logs.map((l) => l.kind).sort()).toEqual(['drop', 'full_report', 'serviced']); // same clock tick, so no order
    expect(logs.find((l) => l.kind === 'serviced')?.bags).toBe(6);
    const stats = await store.neighborhoodStats({ from: '2026-12-07T00:00:00.000Z', to: '2026-12-08T00:00:00.000Z' });
    expect(stats.bagsDroppedOff).toBe(2);
  });

  it('the Heat maps report is the same as asking for each part', async () => {
    await store.signInAs('res');
    await store.createTag({ point: P });
    await store.signInAs('admin');
    const period = { from: '2026-12-07T00:00:00.000Z', to: '2026-12-08T00:00:00.000Z' };
    const r = await store.heatmapReport('volume', period);
    expect(r.cells).toEqual(await store.heatmap('volume', period));
    expect(r.overall).toEqual(await store.metrics(period));
    expect(r.byZone.map((x) => x.zone.id)).toEqual((await store.listZones()).map((z) => z.id));
    for (const { zone, m } of r.byZone) expect(m).toEqual(await store.metrics(period, { zoneId: zone.id }));
    await store.signInAs('res');
    expect(await code(store.heatmapReport('volume', period))).toBe('forbidden');
  });

  it('reads by period and by id: the start counts, the end does not, and no ids means no rows', async () => {
    await store.signInAs('res');
    clock.now = '2026-12-07T13:00:00.000Z';
    const a = await store.createTag({ point: P });
    clock.now = '2026-12-07T14:00:00.000Z';
    const b = await store.createTag({ point: P });
    await store.signInAs('admin');
    const hour = { from: '2026-12-07T13:00:00.000Z', to: '2026-12-07T14:00:00.000Z' };
    expect(new Set((await store.listEvents(hour)).map((e) => e.subjectId))).toEqual(new Set([a.id]));
    expect((await store.exportCsv(hour)).split('\n').filter((l) => l.startsWith('tag,'))).toHaveLength(1);
    expect((await store.listTags({ ids: [b.id, 'nope'] })).map((t) => t.id)).toEqual([b.id]);
    expect(await store.listTags({ ids: [] })).toEqual([]);
    expect(await store.listTags({ statuses: [] })).toEqual([]);
    expect((await store.listProfiles(undefined, ['res', 'nope'])).map((p) => p.id)).toEqual(['res']);
  });

  it('the map keeps a cleaned spot for a day', async () => {
    await store.signInAs('res');
    const t = await store.createTag({ point: P });
    await store.signInAs('admin');
    await store.markCleaned(t.id);
    const onMap = async () => (await store.listPublicMap()).tags.some((x) => x.id === t.id);
    clock.now = '2026-12-08T11:59:00.000Z';
    await store.signInAs('res');
    expect(await onMap()).toBe(true);
    clock.now = '2026-12-08T12:01:00.000Z';
    expect(await onMap()).toBe(false);
  });

  it('the same report sent twice is one tag: a retry, two at once, or after the hourly limit', async () => {
    const requestId = '3f2b1c4d-0000-4000-8000-00000000000a';
    await store.signInAs('res');
    const [a, b] = await Promise.all([store.createTag({ point: P, requestId }), store.createTag({ point: P, requestId })]);
    expect(b.id).toBe(a.id);
    const again = await store.createTag({ point: FAR, requestId });
    expect(again).toMatchObject({ id: a.id, status: 'open', point: P });
    expect((await store.whoami())?.reportCount).toBe(6);
    for (let i = 0; i < 9; i++) await store.createTag({ point: P });
    expect(await code(store.createTag({ point: P }))).toBe('rate_limited');
    expect((await store.createTag({ point: P, requestId })).id).toBe(a.id);
    await store.signInAs('newbie');
    expect(await code(store.createTag({ point: P, requestId }))).toBe('conflict'); // nobody gets someone else's report back
    expect((await store.createTag({ point: P, requestId: 'not a uuid' })).id).not.toContain('uuid');
    await store.signInAs('admin');
    expect((await store.listEvents()).filter((e) => e.subjectId === a.id).map((e) => e.to).sort()).toEqual(['open', 'reported']);
  });

  it('a report opened by its retry first still comes back to the first call, without who confirmed it', async () => {
    await store.signInAs('res');
    const mine = await store.createTag({ point: P });
    await store.signInAs('newbie');
    await store.confirmDuplicate(mine.id);
    // The first call saved the report and then lost the race to open it.
    const res = await store.signInAs('res');
    const late = store as unknown as { openReport(t: typeof mine, me: typeof res): Promise<typeof mine> };
    const got = await late.openReport({ ...mine, status: 'reported' }, res);
    expect(got).toMatchObject({ id: mine.id, status: 'open', duplicateCount: 1 });
    expect(got).not.toHaveProperty('confirmedBy');
  });

  it('A3, A4, A8: metrics, heat map and CSV come from the same records', async () => {
    const period = { from: '2026-12-07T00:00:00.000Z', to: '2026-12-08T00:00:00.000Z' };
    await store.signInAs('res');
    await store.createTag({ point: P });
    await store.signInAs('admin');
    const m = await store.metrics(period);
    expect(m.reports).toBe(1); // the fixture tag has no 'reported' event; only the new one counts
    const cells = await store.heatmap('volume', period);
    // Heat maps read events too, so the event-less fixture tag is left out here as well (it was 2 when
    // the volume layer read tag.createdAt).
    expect(cells.reduce((s, c) => s + c.value, 0)).toBe(1);
    expect(cells.reduce((s, c) => s + c.value, 0)).toBe(m.reports);
    expect((await store.metrics(period, { zoneId: 'south-side' })).reports).toBe(0);
    const csv = await store.exportCsv(period);
    expect(csv.split('\n')).toHaveLength(3);
  });

  it('keeps test spots off the map until an admin turns them on, but a phone always sees its own', async () => {
    const ids = async () => (await store.listPublicMap()).tags.map((t) => t.id);
    await store.signInAs('newbie');
    const mine = await store.createTag({ point: P, test: true });
    expect(mine.test).toBe(true);
    expect(await ids()).toEqual([mine.id]);
    expect(await store.checkDuplicate(NEAR)).toEqual([]); // a test never stands in for a real report
    await store.signInAs('res');
    expect(await ids()).toEqual([]); // not the sample either, though it carries this account's name
    const real = await store.createTag({ point: FAR });
    expect(await ids()).toEqual([real.id]);
    await expect(store.setTestSpots(true)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(store.getTestSpots()).rejects.toMatchObject({ code: 'forbidden' });
    await expect(store.markTest(real.id, true)).rejects.toMatchObject({ code: 'forbidden' });

    await store.signInAs('admin');
    expect(await store.getTestSpots()).toEqual({ shown: false, count: 2 });
    await store.setTestSpots(true);
    expect(await store.getTestSpots()).toEqual({ shown: true, count: 2 });
    await store.signInAs('res');
    const all = (await store.listPublicMap()).tags;
    expect(all.filter((t) => t.test).map((t) => t.id).sort()).toEqual([mine.id, 'old'].sort());
    expect(all.find((t) => t.id === real.id)!.test).toBe(false);
    await store.signInAs('admin');
    await store.setTestSpots(false);
    await store.signInAs('res');
    expect(await ids()).toEqual([real.id]);
  });

  it('an admin marks a spot as a test, which also checks it off, and back', async () => {
    await store.signInAs('res');
    const t = await store.createTag({ point: P });
    await store.signInAs('admin');
    const marked = await store.markTest(t.id, true);
    expect(marked).toMatchObject({ test: true, checkedAt: T0 }); expect(needsCheck(marked)).toBe(false);
    await store.signInAs('newbie');
    expect((await store.listPublicMap()).tags).toEqual([]);
    await store.signInAs('admin');
    await store.markTest(t.id, false);
    await store.signInAs('newbie');
    expect((await store.listPublicMap()).tags.map((x) => x.id)).toEqual([t.id]);
  });

  it('keeps both ratings from the check: a bigger mark, steer clear when hard, and both in the CSV', async () => {
    await store.signInAs('res');
    const t = await store.createTag({ point: P });
    await store.signInAs('admin');
    expect(await store.moderate(t.id, 'approve', undefined, { size: 'large', cleaning: 'hard' })).toMatchObject({ size: 'large', cleaning: 'hard', checkedAt: T0 });
    // A made-up rating is dropped; the ones already there stay.
    expect(await store.moderate(t.id, 'approve', undefined, { size: 'huge', cleaning: 'hard' } as never)).toMatchObject({ size: 'large', cleaning: 'hard' });
    const [seen] = (await store.listPublicMap()).tags;
    expect(seen).toMatchObject({ size: 'large', steerClear: true, test: false });
    expect(Object.keys(seen)).not.toContain('reporterId');
    const [head, ...rows] = (await store.exportCsv({ from: '2026-12-07T00:00:00.000Z', to: '2026-12-08T00:00:00.000Z' })).split('\n');
    expect(head).toMatch(/,size,cleaning,test,spot_number,building$/);
    expect(rows.find((r) => r.includes(t.id))).toMatch(/,large,hard,no,,$/);
    expect(rows.find((r) => r.includes(',old,'))).toMatch(/,yes,,$/);
    for (const r of rows) expect(r.split(',')).toHaveLength(head.split(',').length);
  });

  it('two tabs racing for one tag: only the first wins', async () => {
    const other = h.sibling();
    await store.signInAs('con');
    await other.signInAs('vol');
    const results = await Promise.allSettled([store.assignTag('old', 'con'), other.claimTag('old')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    await store.signInAs('admin');
    const ev = (await store.listEvents()).filter((e) => e.subjectId === 'old' && e.to === 'assigned');
    expect(ev).toHaveLength(1);
  });

  it('the overdue scan leaves a tag alone if it was accepted in the meantime', async () => {
    await store.signInAs('con');
    await store.assignTag('old', 'con');
    expect(await store.runOverdueScan()).toBe(0);
    expect((await store.getTag('old')).assigneeId).toBe('con');
  });

  it('refuses to store a photo without a sanitizer, and writes nothing', async () => {
    await store.signInAs('res');
    expect(await code(store.createTag({ point: P, photo: new Blob(['x']) }))).toBe('not_implemented');
    await store.signInAs('admin');
    expect((await store.listTags()).filter((t) => t.reporterId === 'res')).toHaveLength(1); // only the fixture tag
  });

  it('checkDuplicate returns public records only, never a rejected tag', async () => {
    await store.signInAs('newbie');
    const spam = await store.createTag({ point: P });
    await store.signInAs('admin');
    await store.moderate(spam.id, 'reject', 'spam');
    expect(await store.checkDuplicate(P)).toHaveLength(0);
    await store.signInAs('res');
    const t = await store.createTag({ point: P });
    const [hit] = await store.checkDuplicate(NEAR);
    expect(hit.id).toBe(t.id);
    expect('reporterId' in hit).toBe(false);
  });

  it('release, read notifications, photos, sign out', async () => {
    await store.signInAs('con');
    await store.assignTag('old', 'con');
    expect((await store.releaseTag('old')).status).toBe('open');
    await store.runOverdueScan();
    expect(await store.markNotificationsRead()).toBeGreaterThan(0);
    expect((await store.listNotifications()).every((n) => n.readAt)).toBe(true);
    expect(await store.listPhotos({ tagId: 'old' })).toEqual([]);
    await store.signOut();
    expect(await store.whoami()).toBeNull();
  });

  it('A7: drop-off status changes only through the state machine', async () => {
    await store.signInAs('admin');
    const d = await store.upsertDropoff({ id: 'd1', name: 'Renamed', point: P, zoneId: 'north-side', status: 'full' });
    expect(d.status).toBe('available');
    expect((await store.setDropoffStatus('d1', 'out_of_service')).status).toBe('out_of_service');
    expect((await store.listEvents()).some((e) => e.subjectId === 'd1' && e.to === 'out_of_service')).toBe(true);
  });

  it('C2: the job just accepted is first in my queue', async () => {
    await store.signInAs('con');
    await store.assignTag('old', 'con');
    clock.now = new Date(Date.parse(clock.now) + 60_000).toISOString();
    await store.signInAs('res');
    const t = await store.createTag({ point: P, size: 'small', surface: 'curb' });
    await store.signInAs('con');
    await store.assignTag(t.id, 'con');
    const q = await store.listQueue();
    expect(q.filter((i) => i.tag?.assigneeId === 'con').map((i) => i.tag!.id).slice(0, 2)).toEqual([t.id, 'old']);
  });

  it('A2: admin marking a drop-off full alerts the crew on shift in its zone', async () => {
    await store.signInAs('admin');
    await store.setDropoffStatus('d1', 'full');
    await store.signInAs('con');
    expect((await store.listNotifications()).some((n) => n.type === 'dropoff_full' && n.dropoffId === 'd1')).toBe(true);
  });

  it('R6, C7: bag counts are capped, so one phone cannot inflate the counter', async () => {
    await store.signInAs('res');
    expect((await store.logDrop('d1', NEAR, 1e9)).bags).toBe(10);
    expect((await store.logDrop('d1', NEAR, -5)).bags).toBe(1);
  });

  it('R8: volunteering needs the code of conduct', async () => {
    await store.signInAs('res');
    expect(await code(store.setVolunteer(true))).toBe('forbidden');
    expect((await store.setVolunteer(true, true)).role).toBe('volunteer');
  });

  it('saves a comment for admins only, newest first, and lets them mark it done or delete it', async () => {
    await store.signInAs('res');
    await store.sendFeedback({ kind: 'idea', text: 'More bins' });
    expect(await code(store.listFeedback())).toBe('forbidden');
    clock.now = '2026-12-07T12:05:00.000Z';
    await store.sendFeedback({ kind: 'broken', text: 'It’s "blank"\nand slow' });
    await store.signInAs('admin');
    const [a, b] = await store.listFeedback();
    expect(a).toMatchObject({ kind: 'broken', text: 'It’s "blank"\nand slow', from: 'Rae' });
    expect(b).toMatchObject({ kind: 'idea', text: 'More bins' });
    await store.markFeedbackDone(b.id, true);
    expect((await store.listFeedback())[1].doneAt).toBe(clock.now);
    await store.markFeedbackDone(b.id, false);
    expect((await store.listFeedback())[1].doneAt).toBeUndefined();
    expect(await code(store.markFeedbackDone('nope', true))).toBe('not_found');
    await store.deleteFeedback(a.id);
    expect((await store.listFeedback()).map((f) => f.id)).toEqual([b.id]);
  });

  it('limits comments to 5 an hour, and opens again after the hour', async () => {
    await store.signInAs('res');
    for (let i = 0; i < 5; i++) await store.sendFeedback({ kind: 'other', text: `n${i}` });
    expect(await code(store.sendFeedback({ kind: 'other', text: 'more' }))).toBe('rate_limited');
    clock.now = '2026-12-07T13:01:00.000Z';
    expect(await code(store.sendFeedback({ kind: 'other', text: 'more' }))).toBe('ok');
  });

  it('only an admin can reset a loaded demo', async () => {
    await store.signInAs('res');
    expect(await code(store.resetDemo())).toBe('forbidden');
  });

  it('signing in tells this tab only', async () => {
    const seen: string[] = [];
    const off = store.subscribe('session', (m) => seen.push(m.id ?? 'out'));
    await store.signInAs('res');
    await store.signOut();
    off();
    expect(seen).toEqual(['res', 'out']);
  });

  it('notifies subscribers of changes', async () => {
    const seen: string[] = [];
    const off = store.subscribe('tags', (m) => seen.push(m.channel));
    await store.signInAs('res');
    await store.createTag({ point: P });
    off();
    expect(seen.length).toBeGreaterThan(0);
  });

  describe('311 requests an admin filed by hand', () => {
    const checked = async (over: { test?: boolean } = {}) => {
      await store.signInAs('newbie');
      const t = await store.createTag({ point: P, ...over });
      await store.signInAs('admin');
      await store.moderate(t.id, 'approve', undefined, { size: 'small', cleaning: 'easy' });
      return t;
    };
    it('saves the type and number, keeps the first date when the number comes later, and can be taken back', async () => {
      const t = await checked();
      const first = await store.saveCityRequest(t.id, { kind: 'owner' });
      expect(first.cityRequest).toEqual({ kind: 'owner', sentAt: T0, sentBy: 'admin' });
      clock.now = '2026-12-07T13:00:00.000Z';
      expect((await store.saveCityRequest(t.id, { kind: 'owner', number: '12345678' })).cityRequest).toEqual({ kind: 'owner', number: '311-12345678', sentAt: T0, sentBy: 'admin' });
      await store.saveCityRequest(t.id, null);
      expect((await store.getTag(t.id)).cityRequest).toBeUndefined();
    });
    it('refuses a bad number, an unchecked spot, a test, a closed spot and anyone but an admin', async () => {
      const t = await checked();
      expect(await code(store.saveCityRequest(t.id, { kind: 'owner', number: '123' }))).toBe('bad_city_request');
      expect(await code(store.saveCityRequest(t.id, { kind: 'toString' as never }))).toBe('bad_city_request');
      await store.markCleaned(t.id);
      expect(await code(store.saveCityRequest(t.id, { kind: 'owner' }))).toBe('bad_transition');
      const test = await checked({ test: true });
      expect(await code(store.saveCityRequest(test.id, { kind: 'owner' }))).toBe('forbidden');
      await store.signInAs('res');
      const fresh = await store.createTag({ point: FAR });
      for (const ask of [() => store.saveCityRequest(fresh.id, { kind: 'owner' }), () => store.getCityFacts(fresh.id), () => store.checkPhoto(fresh.id)]) expect(await code(ask())).toBe('forbidden');
      await store.signInAs('admin');
      expect(await code(store.saveCityRequest(fresh.id, { kind: 'owner' }))).toBe('bad_transition');
    });
    it('is never shown to residents', async () => {
      const t = await checked();
      await store.saveCityRequest(t.id, { kind: 'owner', number: '12345678' });
      await store.signInAs('newbie');
      const seen = [await store.getTag(t.id), await store.listMyReports(), await store.listPublicMap(), await store.checkDuplicate(P)];
      expect(JSON.stringify(seen)).not.toMatch(/cityRequest|311-/);
    });
    it('is never shown to the crew', async () => {
      const t = await checked();
      await store.saveCityRequest(t.id, { kind: 'owner', number: '12345678' });
      await store.enterCrewCode((await store.addCrew('Ana')).code);
      const seen = [await store.getTag(t.id), await store.listCrewSpots()];
      expect(seen[1]).toHaveLength(1);
      expect(JSON.stringify(seen)).not.toMatch(/cityRequest|311-/);
    });
    it('starts from the reports at the same place, two weeks back', async () => {
      const t = await checked();
      clock.now = '2026-12-10T12:00:00.000Z';
      await store.signInAs('res');
      const again = await store.createTag({ point: NEAR });
      await store.createTag({ point: FAR });
      await store.signInAs('admin');
      expect(await store.getCityFacts(again.id)).toEqual({ reportedAt: [T0, clock.now] });
      clock.now = '2026-12-23T12:00:00.000Z';
      expect(await store.getCityFacts(again.id)).toEqual({ reportedAt: ['2026-12-10T12:00:00.000Z'] });
      expect((await store.getCityFacts(t.id)).reportedAt).toEqual([T0, '2026-12-10T12:00:00.000Z']); // an older spot always counts itself
    });
    it('has no photo check until one is set up', async () => { const t = await checked(); expect(await store.checkPhoto(t.id)).toBeNull(); });
  });
});

// Keeps the interface honest: both builds must satisfy DataStore.
const _typecheck: DataStore = makeLocal().store;
void _typecheck;
