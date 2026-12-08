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
const memory: PhotoFiles = {
  put: async (p, b) => { files.set(p, b); },
  signedUrl: async (p) => `memory://${p}`,
  remove: async (ps) => { ps.forEach((p) => files.delete(p)); },
};
const pg = sql ? new PgDocDb(sql, memory) : null;
afterAll(async () => { await sql?.end(); });

describe.skipIf(!pg)('shared build', () => {
  const clock = { now: '2026-12-08T15:00:00.000Z' };
  let actor: string | null = null;
  const store = () => new CoreStore({
    db: pg!.db, now: () => clock.now, keepLiveOnReset: true, sanitizePhoto: async (b) => b,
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
    expect(await pg!.deletePhotosBefore('2026-12-08T14:59:00.000Z')).toBe(0);
    expect(await pg!.deletePhotosBefore('2026-12-09T15:01:00.000Z')).toBe(1);
    expect(files.size).toBe(0);
    await s.signInAs('admin');
    expect(await s.listPhotos({ tagId: tag.id })).toHaveLength(0);
    expect((await s.getTag(tag.id)).id).toBe(tag.id);
  });
});
