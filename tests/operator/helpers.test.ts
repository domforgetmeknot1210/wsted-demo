import { describe, expect, it } from 'vitest';
import { DataError } from '@/lib/data/errors';
import type { AppNotification, Point } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { distanceM } from '@/lib/rules/geo';
import { demoPointNear } from '@/lib/ui/demo';
import { tagStatusWord } from '@/lib/ui/status';
import {
  alertHref, checkOnSite, claimRemainingMs, errorMessage, formatAge, formatCountdown, formatDistance, isApplePlatform,
  mapsUrl, markKind, visibleAlerts,
} from '@/components/operator/helpers';

const tag: Point = { lat: 40.72, lng: -73.955 };
const n = (id: string, type: AppNotification['type'], at: string, readAt?: string): AppNotification => ({ id, userId: 'u', type, at, readAt });

describe('formatting', () => {
  it('ages', () => {
    expect(formatAge(0.2)).toBe('just now');
    expect(formatAge(45)).toBe('45 m');
    expect(formatAge(380)).toBe('6 h 20 m');
    expect(formatAge(120)).toBe('2 h');
  });
  it('distance and countdown', () => {
    expect(formatDistance(89.6)).toBe('90 m');
    expect(formatDistance(1250)).toBe('1.3 km');
    expect(formatDistance(undefined)).toBeNull();
    expect(formatCountdown(29 * 60_000 + 59_100)).toBe('30:00');
    expect(formatCountdown(-5)).toBe('0:00');
  });
  it('claim time left', () => {
    expect(claimRemainingMs({ claimedUntil: undefined }, 0)).toBeNull();
    expect(claimRemainingMs({ claimedUntil: new Date(60_000).toISOString() }, 10_000)).toBe(50_000);
  });
});

describe('role branching', () => {
  it('volunteers never see overdue', () => {
    expect(tagStatusWord('overdue', 'volunteer')).toBe('Open');
    expect(tagStatusWord('overdue', 'contractor')).toBe('Overdue');
    expect(markKind({ status: 'overdue' }, 400, 'volunteer')).toBe('aging');
    expect(markKind({ status: 'overdue' }, 400, 'contractor')).toBe('overdue');
    expect(markKind({ status: 'open' }, 5, 'contractor')).toBe('new');
  });
  it('alerts: contractors get the four types, volunteers none', () => {
    const all = [
      n('1', 'new_tag', '2026-01-01T10:00:00Z'),
      n('2', 'tag_overdue', '2026-01-01T12:00:00Z'),
      n('3', 'tag_cleaned', '2026-01-01T13:00:00Z'),
      n('4', 'tag_dispatched', '2026-01-01T11:00:00Z', '2026-01-01T11:05:00Z'),
    ];
    expect(visibleAlerts('contractor', all).map((a) => a.id)).toEqual(['2', '1']);
    expect(visibleAlerts('volunteer', all)).toEqual([]);
  });
  it('alert links', () => {
    expect(alertHref({ tagId: 't1' })).toBe('/op/job/t1');
    expect(alertHref({ dropoffId: 'd1' })).toBe('/op/dropoff/d1');
    expect(alertHref({})).toBeNull();
  });
});

describe('25 m check', () => {
  it('passes inside the rule radius and reports the distance', () => {
    const near = demoPointNear(tag);
    const r = checkOnSite(near, tag);
    expect(r.ok).toBe(true);
    expect(r.distanceM).toBeLessThanOrEqual(RULES.onSiteRadiusM);
  });
  it('fails outside and reports the measured distance', () => {
    const far = { lat: tag.lat + 60 / 111_320, lng: tag.lng };
    const r = checkOnSite(far, tag);
    expect(r.ok).toBe(false);
    expect(r.distanceM).toBe(Math.round(distanceM(far, tag)));
    expect(r.distanceM).toBeGreaterThan(RULES.onSiteRadiusM);
  });
  it('error copy carries the distance from the store', () => {
    expect(errorMessage(new DataError('too_far', 'x', { distanceM: 62 }))).toContain('62 m');
    expect(errorMessage(new DataError('already_claimed'))).toMatch(/No harm done/);
  });
});

describe('navigation', () => {
  it('apple vs google', () => {
    expect(isApplePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17)')).toBe(true);
    expect(isApplePlatform('Mozilla/5.0 (Macintosh)', 'MacIntel', 5)).toBe(true);
    expect(isApplePlatform('Mozilla/5.0 (Linux; Android 14)', 'Linux armv8l', 5)).toBe(false);
    expect(mapsUrl(tag, true)).toContain('maps.apple.com');
    expect(mapsUrl(tag, false)).toContain('google.com/maps');
  });
});
