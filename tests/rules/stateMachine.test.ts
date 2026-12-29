import { describe, expect, it } from 'vitest';
import { canTransitionTag, transitionTag, canTransitionDropoff, transitionDropoff } from '@/lib/rules/stateMachine';
import type { Tag, Dropoff } from '@/lib/data/types';
import { DataError } from '@/lib/data/errors';

const tag = (status: Tag['status']): Tag => ({
  id: 't1', point: { lat: 40.71, lng: -73.95 }, h3: 'x', zoneId: 'north-side', status,
  reporterId: 'r1', createdAt: '2026-12-07T10:00:00.000Z', duplicateCount: 0,
});
const drop = (status: Dropoff['status']): Dropoff => ({
  id: 'd1', name: 'Drop', point: { lat: 40.71, lng: -73.95 }, zoneId: 'north-side', status,
});

describe('tag transitions', () => {
  it.each([
    ['reported', 'open'], ['reported', 'rejected'], ['open', 'assigned'], ['open', 'overdue'],
    ['overdue', 'assigned'], ['assigned', 'on_site'], ['assigned', 'open'], ['assigned', 'not_cleanable'],
    ['on_site', 'cleaned'], ['on_site', 'not_cleanable'],
  ] as const)('allows %s to %s', (from, to) => {
    expect(canTransitionTag(from, to)).toBe(true);
  });

  it.each([
    ['open', 'cleaned'], ['assigned', 'cleaned'], ['cleaned', 'open'], ['rejected', 'open'], ['reported', 'assigned'],
  ] as const)('refuses %s to %s', (from, to) => {
    expect(canTransitionTag(from, to)).toBe(false);
  });

  it('lets an admin close any active tag, and nothing that is already closed', () => {
    for (const from of ['open', 'overdue', 'assigned', 'on_site'] as const) {
      expect(canTransitionTag(from, 'cleaned', 'admin')).toBe(true);
      expect(canTransitionTag(from, 'rejected', 'admin')).toBe(true);
      expect(canTransitionTag(from, 'rejected')).toBe(false);
    }
    for (const from of ['cleaned', 'rejected', 'not_cleanable'] as const) {
      expect(canTransitionTag(from, 'cleaned', 'admin')).toBe(false);
      expect(canTransitionTag(from, 'rejected', 'admin')).toBe(false);
    }
  });

  it('returns the new tag and one event', () => {
    const { tag: next, event } = transitionTag(tag('on_site'), 'cleaned', 'c1', '2026-12-07T11:00:00.000Z', { e: 1 });
    expect(next.status).toBe('cleaned');
    expect(next.cleanedAt).toBe('2026-12-07T11:00:00.000Z');
    expect(event).toMatchObject({ subject: 'tag', subjectId: 't1', actorId: 'c1', from: 'on_site', to: 'cleaned', meta: { e: 1 } });
  });

  it('sets assignedAt when assigned and clears it when released', () => {
    const a = transitionTag(tag('open'), 'assigned', 'c1', '2026-12-07T11:00:00.000Z').tag;
    expect(a.assignedAt).toBe('2026-12-07T11:00:00.000Z');
    const back = transitionTag({ ...a, assigneeId: 'v1', claimedUntil: 'x' }, 'open', 'system', '2026-12-07T11:30:00.000Z').tag;
    expect(back.assigneeId).toBeUndefined();
    expect(back.claimedUntil).toBeUndefined();
    expect(back.assignedAt).toBeUndefined();
  });

  it('throws bad_transition', () => {
    expect(() => transitionTag(tag('open'), 'cleaned', 'c1', 'now')).toThrow(DataError);
    try { transitionTag(tag('open'), 'cleaned', 'c1', 'now'); } catch (e) { expect((e as DataError).code).toBe('bad_transition'); }
  });
});

describe('drop-off transitions', () => {
  it('cycles available, full, available', () => {
    expect(canTransitionDropoff('available', 'full')).toBe(true);
    expect(canTransitionDropoff('full', 'available')).toBe(true);
    expect(canTransitionDropoff('full', 'out_of_service')).toBe(true);
    expect(canTransitionDropoff('out_of_service', 'full')).toBe(false);
  });
  it('stamps lastServicedAt when a full drop-off is serviced', () => {
    const { dropoff, event } = transitionDropoff(drop('full'), 'available', 'c1', '2026-12-07T12:00:00.000Z');
    expect(dropoff.lastServicedAt).toBe('2026-12-07T12:00:00.000Z');
    expect(event.to).toBe('available');
  });
});

it('a crew member goes straight from open to cleaned or not cleanable, and nowhere else', () => {
  for (const from of ['open', 'overdue'] as const) for (const to of ['cleaned', 'not_cleanable'] as const) expect(canTransitionTag(from, to, 'crew')).toBe(true);
  expect(canTransitionTag('open', 'rejected', 'crew')).toBe(false);
  expect(canTransitionTag('reported', 'cleaned', 'crew')).toBe(false);
  expect(canTransitionTag('cleaned', 'open', 'crew')).toBe(false);
});
