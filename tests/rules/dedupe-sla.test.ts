import { describe, expect, it } from 'vitest';
import { findDuplicates } from '@/lib/rules/dedupe';
import { isOverdue, needsRealert, claimExpired, visibleOnPublicMap } from '@/lib/rules/sla';
import type { Tag, Zone } from '@/lib/data/types';

const base: Tag = {
  id: 't1', point: { lat: 40.7181, lng: -73.9571 }, h3: 'x', zoneId: 'north-side', status: 'open',
  reporterId: 'r1', createdAt: '2026-12-07T10:00:00.000Z', duplicateCount: 0,
};
const zone: Zone = { id: 'north-side', name: 'North Side', polygon: [], overdueMinutes: 360 };

describe('findDuplicates', () => {
  const now = '2026-12-07T12:00:00.000Z';
  it('finds an open tag within 15 m in the last 24 h', () => {
    const near = { lat: 40.71818, lng: -73.9571 }; // about 9 m north
    expect(findDuplicates(near, [base], now).map((t) => t.id)).toEqual(['t1']);
  });
  it('ignores tags further than 15 m', () => {
    expect(findDuplicates({ lat: 40.7184, lng: -73.9571 }, [base], now)).toEqual([]); // about 33 m
  });
  it('ignores tags older than 24 h', () => {
    expect(findDuplicates(base.point, [base], '2026-12-08T10:00:01.000Z')).toEqual([]);
  });
  it('ignores closed tags', () => {
    for (const status of ['cleaned', 'not_cleanable', 'rejected'] as const) {
      expect(findDuplicates(base.point, [{ ...base, status }], now)).toEqual([]);
    }
  });
  it('sorts nearest first', () => {
    const far = { ...base, id: 't2', point: { lat: 40.7182, lng: -73.9571 } };
    expect(findDuplicates(base.point, [far, base], now).map((t) => t.id)).toEqual(['t1', 't2']);
  });
});

describe('sla', () => {
  it('is overdue only when open past the zone threshold', () => {
    expect(isOverdue(base, zone, '2026-12-07T15:59:00.000Z')).toBe(false);
    expect(isOverdue(base, zone, '2026-12-07T16:00:01.000Z')).toBe(true);
    expect(isOverdue({ ...base, status: 'assigned' }, zone, '2026-12-07T20:00:00.000Z')).toBe(false);
  });
  it('re-alerts every 120 minutes until assigned', () => {
    const t = { ...base, status: 'overdue' as const };
    expect(needsRealert(t, '2026-12-07T16:00:00.000Z', '2026-12-07T17:59:00.000Z')).toBe(false);
    expect(needsRealert(t, '2026-12-07T16:00:00.000Z', '2026-12-07T18:00:00.000Z')).toBe(true);
    expect(needsRealert({ ...t, status: 'assigned' }, '2026-12-07T16:00:00.000Z', '2026-12-07T19:00:00.000Z')).toBe(false);
  });
  it('expires a volunteer claim after its hold', () => {
    const t = { ...base, status: 'assigned' as const, claimedUntil: '2026-12-07T12:30:00.000Z' };
    expect(claimExpired(t, '2026-12-07T12:29:00.000Z')).toBe(false);
    expect(claimExpired(t, '2026-12-07T12:30:00.000Z')).toBe(true);
  });
  it('fades cleaned tags from the public map after 24 h', () => {
    const c = { ...base, status: 'cleaned' as const, cleanedAt: '2026-12-07T12:00:00.000Z' };
    expect(visibleOnPublicMap(c, '2026-12-08T11:59:00.000Z')).toBe(true);
    expect(visibleOnPublicMap(c, '2026-12-08T12:00:01.000Z')).toBe(false);
    expect(visibleOnPublicMap({ ...base, status: 'reported' }, '2026-12-07T12:00:00.000Z')).toBe(false);
    expect(visibleOnPublicMap({ ...base, status: 'rejected' }, '2026-12-07T12:00:00.000Z')).toBe(false);
  });
});
