import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOG_PARKS } from '@/lib/geo/dogParks';
import { inNeighborhood } from '@/lib/geo/neighborhood';
import { limitMessage, spotLines } from '@/components/resident/helpers';
import { adminLists, needsCheck, nextReportAt } from '@/lib/rules/checks';
import type { PublicTag, Tag } from '@/lib/data/types';

const NOW = '2026-12-22T17:00:00.000Z';
const tag = (id: string, over: Partial<Tag> = {}): Tag => ({
  id, point: { lat: 40.71, lng: -73.95 }, h3: 'x', zoneId: 'north-side', status: 'open', reporterId: 'r', createdAt: '2026-12-22T12:00:00.000Z', duplicateCount: 0, live: true, ...over,
});

describe('the two admin lists', () => {
  it('a real report waits to be checked, a generated one does not, a closed one is on neither list', () => {
    expect(needsCheck(tag('a'))).toBe(true);
    expect(needsCheck(tag('b', { status: 'overdue' }))).toBe(true);
    expect(needsCheck(tag('c', { live: undefined }))).toBe(false);
    expect(needsCheck(tag('d', { checkedAt: NOW }))).toBe(false);
    expect(needsCheck(tag('e', { live: undefined, status: 'reported' }))).toBe(true);
    const lists = adminLists([tag('x', { status: 'cleaned' }), tag('y', { status: 'rejected' }), tag('z', { status: 'not_cleanable' })]);
    expect(lists).toEqual({ toCheck: [], street: [] });
  });
  it('puts the spot nobody has looked at for longest first', () => {
    const { street, toCheck } = adminLists([
      tag('looked', { checkedAt: NOW, createdAt: '2026-12-22T08:00:00.000Z', stillThereAt: '2026-12-22T16:00:00.000Z' }),
      tag('waiting', { checkedAt: NOW, createdAt: '2026-12-22T11:00:00.000Z' }),
      tag('new2', { createdAt: '2026-12-22T16:30:00.000Z' }), tag('new1', { createdAt: '2026-12-22T16:00:00.000Z' }),
    ]);
    expect(street.map((t) => t.id)).toEqual(['waiting', 'looked']);
    expect(toCheck.map((t) => t.id)).toEqual(['new1', 'new2']);
  });
  it('puts real spots to check before tests and samples, however old those are', () => {
    const { toCheck } = adminLists([
      tag('test', { test: true, createdAt: '2026-12-22T08:00:00.000Z' }), tag('sample', { live: undefined, status: 'reported', createdAt: '2026-12-22T09:00:00.000Z' }), tag('real', { createdAt: '2026-12-22T16:00:00.000Z' }),
    ]);
    expect(toCheck.map((t) => t.id)).toEqual(['real', 'test', 'sample']);
  });
});

describe('the hourly limit', () => {
  it('opens an hour after the oldest of the last ten', () => {
    const at = Array.from({ length: 11 }, (_, i) => new Date(Date.parse('2026-12-22T15:59:00.000Z') + i * 300_000).toISOString());
    expect(nextReportAt(at, NOW, 10)).toBe('2026-12-22T17:04:00.000Z'); // 15:59 no longer counts, 16:04 does
    expect(nextReportAt(at.slice(0, 5), NOW, 10)).toBeNull();
    expect(limitMessage(null)).toMatch(/^That’s 10 spots/);
  });
});

describe('the card on the map', () => {
  it('says how old a spot is and what is known now', () => {
    const t: PublicTag = { id: 'a', point: { lat: 0, lng: 0 }, status: 'overdue', createdAt: '2026-12-22T15:00:00.000Z' };
    expect(spotLines(t, NOW)).toEqual({ title: 'Logged 2 h ago', line: 'No update since' });
    expect(spotLines({ ...t, stillThereAt: '2026-12-22T16:20:00.000Z' }, NOW).line).toBe('Still there, checked 40 min ago');
    expect(spotLines({ ...t, status: 'cleaned', cleanedAt: '2026-12-22T16:45:00.000Z' }, NOW).line).toBe('Cleaned 15 min ago');
  });
});

describe('dog parks', () => {
  it('are all inside what the map can show, each once', () => {
    expect(DOG_PARKS).toHaveLength(8);
    expect(new Set(DOG_PARKS.map((p) => p.id)).size).toBe(8);
    expect(DOG_PARKS.every((p) => inNeighborhood(p.point))).toBe(true);
  });
});

describe('parked screens', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  const visit = async (path: string) => {
    vi.resetModules();
    const redirect = vi.fn(() => { throw new Error('redirected'); });
    vi.doMock('next/navigation', () => ({ redirect }));
    const { default: Layout } = await import(path);
    try { Layout({ children: 'page' }); } catch { /* redirect throws, as in Next */ }
    return redirect.mock.calls[0] ?? null;
  };
  const RESIDENT = ['@/app/(operator)/op/layout', '@/app/(resident)/r/profile/layout', '@/app/(resident)/r/dropoffs/layout'];
  const ADMIN = ['@/app/(admin)/admin/crew/layout', '@/app/(admin)/admin/moderation/layout', '@/app/(admin)/admin/dropoffs/layout'];
  it('send old links to the map or the admin lists', async () => {
    for (const p of RESIDENT) expect(await visit(p)).toEqual(['/r']);
    for (const p of ADMIN) expect(await visit(p)).toEqual(['/admin']);
  });
  it('open again with one setting', async () => {
    vi.stubEnv('NEXT_PUBLIC_SHOW_CREW', 'true');
    for (const p of [...RESIDENT, ...ADMIN]) expect(await visit(p)).toBeNull();
  });
});
