// F8: the scheduled run does its work with no app traffic, and only Vercel can start it. In-memory database.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyMemory, memory, PgDocDb, snapshot } from '../helpers/memoryServer';
import { generateSeed } from '@/lib/seed';
import { DEMO_SPOT } from '@/lib/seed/accounts';
import type { Photo, Tag } from '@/lib/data/types';

vi.mock('@/lib/server/PgDocDb', () => import('../helpers/memoryServer'));
vi.hoisted(() => {
  process.env.SUPABASE_URL = 'http://supabase.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-key';
  process.env.POSTGRES_URL = 'postgresql://nobody@127.0.0.1:1/none';
});

import { GET } from '@/app/api/jobs/route';
import { CoreStore } from '@/lib/data/CoreStore';
import { runLateJobs } from '@/lib/server/hosted';

const SECRET = 'test-only-cron-secret';
const run = async (auth?: string) => {
  const res = await GET(new Request('http://app.test/api/jobs', { headers: auth === undefined ? {} : { authorization: auth } }));
  return { status: res.status, body: await res.json() };
};
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const tag = (id: string, over: Partial<Tag>): Tag => ({
  id, point: DEMO_SPOT, h3: '8a2a100d2', zoneId: 'north-side', status: 'open', reporterId: 'res-x', createdAt: ago(30), duplicateCount: 0, ...over,
});
async function addPhoto(id: string, takenAt: string) {
  const p = await new PgDocDb().storePhoto({ id, kind: 'before', blob: new Blob(['x']), point: DEMO_SPOT, takenAt, tagId: 'fresh' } as Photo);
  await memory.dexie.photos.add(p);
}

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 202 })));
  process.env.CRON_SECRET = SECRET;
  await emptyMemory();
  const seed = generateSeed({ now: new Date().toISOString() });
  await memory.dexie.profiles.bulkAdd(seed.profiles);
  await memory.dexie.zones.bulkAdd(seed.zones);
  await memory.dexie.tags.bulkAdd([
    tag('fresh', {}),
    tag('late', { createdAt: ago(7 * 60) }),
    tag('expired', { status: 'assigned', assigneeId: 'volunteer-1', claimedUntil: ago(1) }),
    tag('held', { status: 'assigned', assigneeId: 'volunteer-1', claimedUntil: ago(-20) }),
  ]);
  await addPhoto('old', ago(24 * 60 + 1));
  await addPhoto('new', ago(23 * 60));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); delete process.env.CRON_SECRET; });

describe('a scheduled run', () => {
  it('keeps the crew’s photos for 30 days, files included', async () => {
    const day = 24 * 60;
    for (const [id, min] of [['crew-new', 29 * day], ['crew-old', 30 * day + 1]] as const) {
      const p = await new PgDocDb().storePhoto({ id, kind: 'after', byCrew: true, blob: new Blob(['x']), point: DEMO_SPOT, takenAt: ago(min), tagId: 'fresh' } as Photo);
      memory.storedAt.set((p as Photo & { path: string }).path, ago(min));
      await memory.dexie.photos.add(p);
    }
    await run(`Bearer ${SECRET}`);
    expect((await memory.dexie.photos.toArray()).map((p) => p.id).sort()).toEqual(['crew-new', 'new']);
    expect([...memory.files.keys()].sort()).toEqual(['crew/fresh/crew-new.jpg', 'fresh/new.jpg']);
  });
  it('deletes day-old photos and their files, marks overdue tags, alerts, and releases expired claims', async () => {
    const r = await run(`Bearer ${SECRET}`);
    expect(r).toEqual({ status: 200, body: { ok: true, photosDeleted: 1, strayFilesDeleted: 0, overdueAlerts: 1, claimsReleased: 1, failed: [] } });
    expect((await memory.dexie.photos.toArray()).map((p) => p.id)).toEqual(['new']);
    expect([...memory.files.keys()]).toEqual(['fresh/new.jpg']);
    expect(Object.fromEntries((await memory.dexie.tags.toArray()).map((t) => [t.id, t.status]))).toEqual({ fresh: 'open', late: 'overdue', expired: 'open', held: 'assigned' });
    expect(await memory.dexie.notifications.where('tagId').equals('late').count()).toBeGreaterThan(0);
    expect(fetch).toHaveBeenCalled(); // open screens are told
  });
  it('deletes a file past its day even when no record points to it, and leaves a newer one', async () => {
    for (const [path, min] of [['gone/a.jpg', 24 * 60 + 1], ['recent/b.jpg', 60]] as const) {
      memory.files.set(path, new Blob(['x']));
      memory.storedAt.set(path, ago(min));
    }
    expect((await run(`Bearer ${SECRET}`)).body).toMatchObject({ ok: true, strayFilesDeleted: 1 });
    expect([...memory.files.keys()].sort()).toEqual(['fresh/new.jpg', 'recent/b.jpg']);
  });
  it('alerts nobody twice when the same run arrives again', async () => {
    await run(`Bearer ${SECRET}`);
    const n = await memory.dexie.notifications.count();
    expect((await run(`Bearer ${SECRET}`)).status).toBe(200);
    expect(await memory.dexie.notifications.count()).toBe(n);
  });
  it('reports a failed photo clean-up without the reason, and still does the other jobs', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(PgDocDb.prototype, 'deletePhotosBefore').mockRejectedValue(new Error('storage says: secret detail'));
    const r = await run(`Bearer ${SECRET}`);
    expect(r).toMatchObject({ status: 500, body: { ok: false, failed: ['photos'], overdueAlerts: 1, claimsReleased: 1 } });
    expect(JSON.stringify(r.body)).not.toContain('secret detail');
  });
});

describe('app traffic', () => {
  it('does the jobs only when the schedule is late, and looks only every few minutes', async () => {
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    const store = () => new CoreStore({ db: new PgDocDb().db, session: { get: () => null, set: () => {} } });
    try {
      await run(`Bearer ${SECRET}`);
      await addPhoto('old2', ago(25 * 60));
      await runLateJobs(store()); // the schedule ran a moment ago
      expect(await memory.dexie.photos.get('old2')).toBeDefined();
      vi.setSystemTime(start + 26 * 60_000);
      await runLateJobs(store());
      expect(await memory.dexie.photos.get('old2')).toBeUndefined();
      await addPhoto('old3', ago(25 * 60));
      memory.meta.clear();
      await runLateJobs(store()); // looked a moment ago, so it does not ask again
      expect(await memory.dexie.photos.get('old3')).toBeDefined();
    } finally { vi.useRealTimers(); }
  });
});

describe('anyone else', () => {
  it.each([undefined, '', 'Bearer ', 'Bearer wrong', SECRET, `bearer ${SECRET}`])('is refused with %j, and nothing changes', async (auth) => {
    const before = await snapshot();
    expect(await run(auth)).toEqual({ status: 401, body: { ok: false } });
    expect(await snapshot()).toBe(before);
  });
  it.each([undefined, '', 'short'])('is refused when the secret on the server is %j', async (value) => {
    if (value === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = value;
    for (const auth of [undefined, 'Bearer undefined', `Bearer ${value ?? ''}`]) expect((await run(auth)).status).toBe(401);
  });
});

it('is scheduled within the Vercel free plan: every 15 minutes, no more often', () => {
  const { schedules } = JSON.parse(readFileSync(path.resolve(__dirname, '../../vercel.json'), 'utf8'));
  expect(schedules).toEqual({ 'wsted-jobs': { schedule: '*/15 * * * *', path: '/api/jobs', requestMethod: 'GET' } });
});
