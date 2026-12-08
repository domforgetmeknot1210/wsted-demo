import { describe, expect, it } from 'vitest';
import { median, computeMetrics } from '@/lib/rules/metrics';
import type { Profile, StatusEvent, Tag, Zone } from '@/lib/data/types';

// Hand-counted fixture: 4 tags in one zone, threshold 360 min.
const zones: Zone[] = [{ id: 'z', name: 'Z', polygon: [], overdueMinutes: 360 }];
const profiles: Profile[] = [
  { id: 'c1', role: 'contractor', displayName: 'C', reportCount: 0 },
  { id: 'v1', role: 'volunteer', displayName: 'V', reportCount: 0 },
];
const t = (id: string, status: Tag['status'], createdAt: string, cleanedAt?: string, assigneeId?: string): Tag => ({
  id, point: { lat: 0, lng: 0 }, h3: 'h', zoneId: 'z', status, reporterId: 'r', createdAt, cleanedAt, assigneeId, duplicateCount: 0,
});
const tags: Tag[] = [
  t('a', 'cleaned', '2026-12-07T08:00:00.000Z', '2026-12-07T09:00:00.000Z', 'c1'), // 60 min, SLA met
  t('b', 'cleaned', '2026-12-07T08:00:00.000Z', '2026-12-07T16:00:00.000Z', 'c1'), // 480 min, SLA missed
  t('c', 'cleaned', '2026-12-07T10:00:00.000Z', '2026-12-07T12:00:00.000Z', 'v1'), // 120 min, volunteer
  t('d', 'open', '2026-12-07T11:00:00.000Z'),
];
const ev = (subjectId: string, to: Tag['status'], at: string, actorId = 'x'): StatusEvent => ({
  id: subjectId + to, subject: 'tag', subjectId, actorId, from: null, to, at,
});
const events: StatusEvent[] = [
  ev('a', 'reported', '2026-12-07T08:00:00.000Z'), ev('a', 'cleaned', '2026-12-07T09:00:00.000Z', 'c1'),
  ev('b', 'reported', '2026-12-07T08:00:00.000Z'), ev('b', 'cleaned', '2026-12-07T16:00:00.000Z', 'c1'),
  ev('c', 'reported', '2026-12-07T10:00:00.000Z'), ev('c', 'cleaned', '2026-12-07T12:00:00.000Z', 'v1'),
  ev('d', 'reported', '2026-12-07T11:00:00.000Z'),
];

describe('median', () => {
  it('handles odd, even and empty lists', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('computeMetrics', () => {
  const m = computeMetrics({
    tags, events, zones, profiles,
    period: { from: '2026-12-07T00:00:00.000Z', to: '2026-12-08T00:00:00.000Z' },
    now: '2026-12-07T18:00:00.000Z',
  });
  it('counts reports, cleanups and open tags', () => {
    expect(m.reports).toBe(4);
    expect(m.cleaned).toBe(3);
    expect(m.openNow).toBe(1);
  });
  it('takes the median of 60, 120 and 480 minutes', () => {
    expect(m.medianMinutesToClean).toBe(120);
  });
  it('shares SLA met and volunteer cleanups', () => {
    expect(m.slaMet).toBeCloseTo(2 / 3);
    expect(m.volunteerShare).toBeCloseTo(1 / 3);
  });
  it('flags the open tag as overdue at 18:00 (open 7 h)', () => {
    expect(m.overdueNow).toBe(1);
  });
});
