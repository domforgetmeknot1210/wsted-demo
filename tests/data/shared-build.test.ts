// Shared build only (Postgres): real reports survive Reset demo, and photos go after a day.
// Runs when WSTED_TEST_PG_URL points at a database (pnpm test:pg with the local Supabase stack).
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { CoreStore } from '@/lib/data/CoreStore';
import { PgDocDb, type PhotoFiles } from '@/lib/server/PgDocDb';
import { generateSeed } from '@/lib/seed';
import { DEMO_SPOT } from '@/lib/seed/accounts';

const URL = process.env.WSTED_TEST_PG_URL;
const sql = URL ? postgres(URL, { max: 2, onnotice: () => {} }) : null;
const files = new Map<string, Blob>();
const storedAt = new Map<string, string>();
const memory: PhotoFiles = {
  put: async (p, b) => { files.set(p, b); storedAt.set(p, new Date().toISOString()); },
  signedUrl: async (p) => `memory://${p}`,
  remove: async (ps) => { ps.forEach((p) => files.delete(p)); },
  storedBefore: async (cutoff, limit, crew) => [...files.keys()].filter((p) => p.startsWith('crew/') === crew && storedAt.get(p)! < cutoff).slice(0, limit),
};
const pg = sql ? new PgDocDb(sql, memory) : null;
afterAll(async () => { await sql?.end(); });

describe.skipIf(!pg)('shared build', () => {
  const clock = { now: '2026-12-08T15:00:00.000Z' };
  let actor: string | null = null;
  const store = () => new CoreStore({
    db: pg!.db, now: () => clock.now, keepLiveOnReset: true, sanitizePhoto: async (b) => b, storePhoto: (p) => pg!.storePhoto(p),
    removePhotoFiles: (ps) => pg!.removePhotoFiles(ps),
    seed: (now) => generateSeed({ now }), session: { get: () => actor, set: (id) => { actor = id; } },
  });

  beforeEach(async () => { await pg!.truncateAll(); files.clear(); actor = null; });

  it('Reset demo replaces generated data but keeps real reports, their history, photos and reporters', async () => {
    const s = store();
    await s.resetDemo();
    await pg!.db.profiles.put({ id: 'res-real', role: 'resident', displayName: 'Real', reportCount: 5, live: true });
    await s.signInAs('res-real');
    const tag = await s.createTag({ point: DEMO_SPOT, photo: new Blob(['jpg'], { type: 'image/jpeg' }) });
    expect(tag.live).toBe(true);
    await s.signInAs('admin');
    const before = (await s.listTags()).length;
    await s.resetDemo();
    const after = await s.listTags();
    expect(after.some((t) => t.id === tag.id)).toBe(true);
    expect(after.length).toBe(before); // seed regenerated, real tag kept
    expect((await s.listEvents()).filter((e) => e.subjectId === tag.id).length).toBeGreaterThan(0);
    expect(await s.listPhotos({ tagId: tag.id })).toHaveLength(1);
    expect((await pg!.db.profiles.get('res-real'))?.reportCount).toBe(6);
  });

  it('photos older than a day are deleted; the tag and its log stay', async () => {
    const s = store();
    await s.resetDemo();
    await pg!.db.profiles.put({ id: 'res-real', role: 'resident', displayName: 'Real', reportCount: 5, live: true });
    await s.signInAs('res-real');
    const tag = await s.createTag({ point: DEMO_SPOT, photo: new Blob(['jpg'], { type: 'image/jpeg' }) });
    expect(files.size).toBe(1);
    expect(await pg!.deletePhotosBefore('2026-12-08T14:59:00.000Z', '2026-12-08T14:59:00.000Z')).toBe(0);
    expect(await pg!.deletePhotosBefore('2026-12-09T15:01:00.000Z', '2026-12-09T15:01:00.000Z')).toBe(1);
    expect(files.size).toBe(0);
    await s.signInAs('admin');
    expect(await s.listPhotos({ tagId: tag.id })).toHaveLength(0);
    expect((await s.getTag(tag.id)).id).toBe(tag.id);
  });

  it('leaves no photo behind when a report fails to save', async () => {
    const s = store();
    await s.resetDemo();
    await pg!.db.profiles.put({ id: 'res-real', role: 'resident', displayName: 'Real', reportCount: 0, live: true });
    await s.signInAs('res-real');
    await sql!`alter table wsted_photos rename to wsted_photos_away`;
    try {
      await expect(s.createTag({ point: DEMO_SPOT, photo: new Blob(['jpg'], { type: 'image/jpeg' }) })).rejects.toThrow();
    } finally { await sql!`alter table wsted_photos_away rename to wsted_photos`; }
    expect(files.size).toBe(0);
    expect(await pg!.db.tags.where('reporterId').equals('res-real').count()).toBe(0);
  });

  it('deletes the photo of a rejected report right away, and keeps an approved one', async () => {
    const s = store();
    await s.resetDemo();
    await pg!.db.profiles.put({ id: 'res-real', role: 'resident', displayName: 'Real', reportCount: 0, live: true });
    await s.signInAs('res-real');
    const send = () => s.createTag({ point: DEMO_SPOT, photo: new Blob(['jpg'], { type: 'image/jpeg' }) });
    const [bad, good] = [await send(), await send()];
    await s.signInAs('admin');
    await s.moderate(bad.id, 'reject');
    await s.moderate(good.id, 'approve');
    expect([...files.keys()].every((p) => p.startsWith(good.id))).toBe(true);
    expect(files.size).toBe(1);
    expect(await s.listPhotos({ tagId: bad.id })).toHaveLength(0);
    expect(await s.listPhotos({ tagId: good.id })).toHaveLength(1);
  });

  it('takes old files in batches', async () => {
    for (const p of ['a', 'b', 'c']) { files.set(p, new Blob(['x'])); storedAt.set(p, '2026-12-01T00:00:00.000Z'); }
    expect(await pg!.deleteFilesBefore('2026-12-02T00:00:00.000Z', '2026-12-02T00:00:00.000Z', 2)).toBe(2);
    expect(await pg!.deleteFilesBefore('2026-12-02T00:00:00.000Z', '2026-12-02T00:00:00.000Z', 2)).toBe(1);
    expect(files.size).toBe(0);
  });

  it('keeps the crew’s photos and files past a day, until their own date', async () => {
    const s = store();
    await s.resetDemo();
    await s.signInAs('admin');
    const ana = await s.addCrew('Ana');
    await s.signInAs(ana.member.id);
    const jpg = () => new Blob(['jpg'], { type: 'image/jpeg' });
    const spot = await s.logSpot({ photo: jpg(), point: DEMO_SPOT, spotNumber: await s.getCrewNumber() });
    await s.cleanSpot(spot.id, { photo: jpg(), point: DEMO_SPOT });
    expect([...files.keys()].every((p) => p.startsWith('crew/'))).toBe(true);
    const later = '2027-06-01T00:00:00.000Z', earlier = '2026-01-01T00:00:00.000Z';
    expect(await pg!.deletePhotosBefore(later, earlier)).toBe(0);
    expect(await pg!.deleteFilesBefore(later, earlier)).toBe(0);
    expect(await s.listPhotos({ tagId: spot.id })).toHaveLength(2);
    expect(await pg!.deletePhotosBefore(earlier, later)).toBe(2);
    expect(files.size).toBe(0);
    await s.signInAs('admin');
    expect(await s.getTag(spot.id)).toMatchObject({ status: 'cleaned', spotNumber: 1 }); // the log stays
  });

  it('marks everything sent from a preview as a test, and hides tests even before the settings table exists', async () => {
    await store().resetDemo();
    await pg!.db.profiles.put({ id: 'res-real', role: 'resident', displayName: 'Real', reportCount: 5, live: true });
    const preview = new CoreStore({ db: pg!.db, now: () => clock.now, session: { get: () => 'res-real', set: () => {} }, testBuild: true });
    const tag = await preview.createTag({ point: DEMO_SPOT });
    expect(tag.test).toBe(true);
    await sql!`alter table wsted_settings rename to wsted_settings_away`;
    try {
      expect((await preview.listPublicMap()).tags.map((t) => t.id)).toEqual([tag.id]); // its own, none of the samples
      actor = 'admin';
      expect((await store().getTestSpots()).shown).toBe(false);
      await expect(store().setTestSpots(true)).rejects.toThrow();
    } finally { await sql!`alter table wsted_settings_away rename to wsted_settings`; }
    await store().setTestSpots(true);
    expect((await store().listPublicMap()).tags.length).toBeGreaterThan(1);
  });

  it('Reset deletes the files of photos it does not keep (crew photos on generated tags)', async () => {
    const s = store();
    await s.resetDemo();
    await s.signInAs('contractor-1');
    const job = (await s.listQueue()).find((i) => i.tag && i.tag.status !== 'assigned' && i.tag.assigneeId !== 'contractor-1')?.tag
      ?? (await s.listQueue()).find((i) => i.tag)!.tag!;
    if (job.status !== 'assigned') await s.assignTag(job.id, 'contractor-1');
    await s.arrive(job.id, job.point);
    await s.confirmClean(job.id, new Blob(['after'], { type: 'image/jpeg' }), job.point);
    expect(files.size).toBe(1);
    await s.signInAs('admin');
    await s.resetDemo();
    expect(files.size).toBe(0);
  });

  it('counts passcode tries one by one even when they arrive together, and starts over after the window', async () => {
    const seen = await Promise.all(Array.from({ length: 12 }, () => pg!.countTry('passcode_tries:x', 60_000)));
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(await pg!.countTry('passcode_tries:y', 60_000)).toBe(1);
    await pg!.setMeta('passcode_tries:x', `12:${Date.now() - 61_000}`);
    expect(await pg!.countTry('passcode_tries:x', 60_000)).toBe(1);
    await pg!.forgetTries('passcode_tries:x');
    expect(await pg!.getMeta('passcode_tries:x')).toBeNull();
  });

  it('forgets tries once their window is over, and leaves the rest of the housekeeping rows alone', async () => {
    await pg!.setMeta('report_tries:old', `3:${Date.now() - 3_700_000}`);
    await pg!.setMeta('passcode_tries:new', `2:${Date.now()}`);
    await pg!.setMeta('jobs_at', '1');
    await pg!.forgetOldTries(3_600_000);
    expect(await pg!.getMeta('report_tries:old')).toBeNull();
    expect(await pg!.getMeta('passcode_tries:new')).toMatch(/^2:/);
    expect(await pg!.getMeta('jobs_at')).toBe('1');
  });

  it('holds the hourly limit when one phone sends many reports at once', async () => {
    await store().resetDemo();
    await pg!.db.profiles.put({ id: 'res-real', role: 'resident', displayName: 'Real', reportCount: 0, live: true });
    actor = 'res-real';
    const sent = await Promise.allSettled(Array.from({ length: 25 }, () => store().createTag({ point: DEMO_SPOT })));
    expect(sent.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
    expect(await pg!.db.tags.where('reporterId').equals('res-real').count()).toBe(10);
  });

  it('keeps only the newest overdue alert per person and tag, and leaves other alerts alone', async () => {
    const n = (id: string, userId: string, type: string, tagId: string, at: string) => ({ id, userId, type, tagId, at });
    await pg!.db.notifications.bulkAdd([
      n('a1', 'admin', 'tag_overdue', 't1', '2026-12-08T10:00:00.000Z'), n('a2', 'admin', 'tag_overdue', 't1', '2026-12-08T12:00:00.000Z'),
      n('b1', 'contractor-1', 'tag_overdue', 't1', '2026-12-08T10:00:00.000Z'), n('c1', 'admin', 'tag_overdue', 't2', '2026-12-08T09:00:00.000Z'),
      n('d1', 'admin', 'not_cleanable', 't1', '2026-12-08T09:00:00.000Z'), n('d2', 'admin', 'not_cleanable', 't1', '2026-12-08T09:30:00.000Z'),
    ] as never);
    await pg!.dropRepeatedOverdueAlerts();
    expect((await pg!.db.notifications.toArray()).map((x) => x.id)).toEqual(['a2', 'b1', 'c1', 'd1', 'd2']);
  });
});
