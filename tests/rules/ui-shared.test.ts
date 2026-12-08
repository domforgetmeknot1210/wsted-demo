import { describe, expect, it } from 'vitest';
import { tagStatusWord, tagDetails } from '@/lib/ui/status';
import { isDemoMode, demoPointNear, isAt } from '@/lib/ui/demo';
import { tagLook } from '@/lib/ui/map';
import { zoneMissedSla } from '@/lib/rules/sla';
import { RULES } from '@/lib/rules/config';

describe('shared status words', () => {
  it('reads the same across roles, except overdue for residents and volunteers', () => {
    expect(tagStatusWord('on_site', 'resident')).toBe('Crew on site');
    expect(tagStatusWord('on_site', 'contractor')).toBe('Crew on site');
    expect(tagStatusWord('overdue', 'resident')).toBe('Open');
    expect(tagStatusWord('overdue', 'volunteer')).toBe('Open');
    expect(tagStatusWord('overdue', 'contractor')).toBe('Overdue');
    expect(tagStatusWord('rejected')).toBe('Not accepted');
    expect(tagDetails({ size: 'large', surface: 'tree_pit' })).toBe('Large · Tree pit');
  });
});

describe('demo mode', () => {
  it('is explicit when set, on in development otherwise', () => {
    expect(isDemoMode('true', 'production')).toBe(true);
    expect(isDemoMode('false', 'development')).toBe(false);
    expect(isDemoMode(undefined, 'development')).toBe(true);
    expect(isDemoMode(undefined, 'production')).toBe(false);
  });
  it('places you inside the on-site radius', () => {
    const t = { lat: 40.718, lng: -73.955 };
    expect(isAt(demoPointNear(t), t)).toBe(true);
    expect(isAt({ lat: 40.72, lng: -73.955 }, t)).toBe(false);
  });
});

describe('tag look', () => {
  const now = '2026-12-07T12:00:00.000Z';
  it('grows with age up to the overdue threshold and rings assigned tags', () => {
    const young = tagLook({ status: 'open', createdAt: now }, now);
    const old = tagLook({ status: 'open', createdAt: '2026-12-07T05:00:00.000Z' }, now);
    expect(young.kind).toBe('new');
    expect(old.kind).toBe('aging');
    expect(old.radius).toBeGreaterThan(young.radius);
    expect(tagLook({ status: 'assigned', createdAt: now }, now).kind).toBe('assigned');
  });
  it('fades a cleaned tag over 24 h', () => {
    const fresh = tagLook({ status: 'cleaned', createdAt: '2026-12-07T10:00:00.000Z', cleanedAt: now }, now);
    const later = tagLook({ status: 'cleaned', createdAt: '2026-12-07T10:00:00.000Z', cleanedAt: now }, '2026-12-08T00:00:00.000Z');
    expect(fresh.opacity).toBe(1);
    expect(later.opacity).toBeLessThan(0.6);
  });
});

describe('zoneMissedSla', () => {
  const zone = { overdueMinutes: RULES.overdueMinutes };
  it('flags a slow median or anything overdue now', () => {
    expect(zoneMissedSla({ medianMinutesToClean: 100, overdueNow: 0 }, zone)).toBe(false);
    expect(zoneMissedSla({ medianMinutesToClean: RULES.overdueMinutes + 1, overdueNow: 0 }, zone)).toBe(true);
    expect(zoneMissedSla({ medianMinutesToClean: 100, overdueNow: 2 }, zone)).toBe(true);
  });
});
