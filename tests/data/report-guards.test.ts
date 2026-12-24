// What the shared build accepts as a report, called through the real route against an in-memory database.
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { emptyMemory, memory } from '../helpers/memoryServer';
import { RULES } from '@/lib/rules/config';
import { DEMO_SPOT } from '@/lib/seed/accounts';

vi.mock('@/lib/server/PgDocDb', () => import('../helpers/memoryServer'));
vi.mock('next/server', () => ({ after: () => {} }));
vi.hoisted(() => {
  process.env.SUPABASE_URL = 'http://supabase.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-key';
  process.env.POSTGRES_URL = 'postgresql://nobody@127.0.0.1:1/none';
});

import { POST } from '@/app/api/store/route';

const PHOTO = { __blob: Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 1, 2]).toString('base64'), type: 'image/jpeg' };
const phone = (n: number) => `phone-${String(n).padStart(12, '0')}`;
async function call(method: string, args: unknown[] = [], device = phone(0), ip = '203.0.113.1') {
  const res = await POST(new Request('http://app.test/api/store', {
    method: 'POST', headers: { 'x-wsted-device': device, 'x-real-ip': ip }, body: JSON.stringify({ method, args }),
  }));
  return await res.json() as { ok: boolean; code?: string; result: { id: string; duplicateCount: number; point: unknown; size?: unknown; surface?: unknown } };
}
const report = (device?: string, ip?: string, more = {}) => call('createTag', [{ point: DEMO_SPOT, photo: PHOTO, ...more }], device, ip);

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 202 })));
  await emptyMemory();
  await call('whoami');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('a report', () => {
  it('needs a photo', async () => {
    for (const photo of [undefined, null, 'x', {}]) expect(await call('createTag', [{ point: DEMO_SPOT, photo }])).toMatchObject({ ok: false, code: 'bad_photo' });
  });
  it('keeps known fields only', async () => {
    const { result } = await report(undefined, undefined, { point: { ...DEMO_SPOT, note: 'x'.repeat(1000) }, size: '=1+1', surface: { a: 1 } });
    const saved = (await memory.dexie.tags.get(result.id))!;
    expect(JSON.stringify(saved)).not.toContain('xxx');
    expect(saved.size).toBeUndefined();
    expect(saved.surface).toBeUndefined();
    expect(saved.point).toMatchObject({ lat: DEMO_SPOT.lat, lng: DEMO_SPOT.lng });
  });
  it.each([null, undefined, {}, { lat: '40.7181', lng: '-73.9571' }])('is refused at %j', async (point) => {
    expect(await call('createTag', [{ point, photo: PHOTO }])).toMatchObject({ ok: false, code: 'outside_area' });
  });
});

describe('the limit per network address', () => {
  it('holds when every report comes with a new phone id, and opens again after an hour', async () => {
    const max = RULES.reportsPerAddressPerHour;
    const sent = await Promise.all(Array.from({ length: max + 5 }, (_, i) => report(phone(i + 1))));
    expect(sent.filter((r) => r.ok)).toHaveLength(max);
    expect(sent.filter((r) => !r.ok).every((r) => r.code === 'rate_limited')).toBe(true);
    expect((await report(phone(900), '203.0.113.2')).ok).toBe(true);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 61 * 60_000 });
    expect((await report(phone(901))).ok).toBe(true);
  });
  it('does not store the address', async () => {
    await report();
    expect([...memory.meta.entries()].join()).toContain('report_tries:');
    expect([...memory.meta.entries()].join()).not.toContain('203.0.113.1');
  });
});

describe('"Same one"', () => {
  it('counts each phone once, and never the one that reported it', async () => {
    const { result: { id } } = await report();
    expect((await call('confirmDuplicate', [id])).result.duplicateCount).toBe(0);
    for (let i = 0; i < 3; i++) expect((await call('confirmDuplicate', [id], phone(1))).result.duplicateCount).toBe(1);
    expect((await call('confirmDuplicate', [id], phone(2))).result.duplicateCount).toBe(2);
  });
  it('never tells the reporter which phones confirmed', async () => {
    const { result: { id } } = await report();
    const r = await call('confirmDuplicate', [id], phone(1));
    const all = JSON.stringify([r, await call('getTag', [id]), await call('listMyReports'), await call('listPublicMap')]);
    expect(all).toContain(id);
    expect(all).not.toContain('confirmedBy');
  });
  it('is refused once the spot is closed', async () => {
    const { result: { id } } = await report();
    await memory.dexie.tags.update(id, { status: 'cleaned' });
    expect(await call('confirmDuplicate', [id], phone(1))).toMatchObject({ ok: false, code: 'bad_transition' });
  });
});
