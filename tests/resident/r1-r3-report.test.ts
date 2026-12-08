// R1 (photo, GPS or pin, retry), R2 (chips), R3 (duplicates). Pure helpers and presentational pieces.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DataError } from '@/lib/data/errors';
import type { DataErrorCode } from '@/lib/data/errors';
import type { PublicTag } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { zoneFor, insideDemoArea } from '@/lib/rules/geo';
import { ZONES } from '@/lib/geo/williamsburg';
import { ChipGroup, DuplicateCard } from '@/components/resident/ui';
import {
  DEMO_POINT, SIZE_CHIPS, SURFACE_CHIPS, duplicateSummary, errorMessage, isDemoEnabled, nearestDuplicate, unresolvedDuplicates, withRetry,
} from '@/components/resident/helpers';

const NOW = '2026-12-08T12:00:00.000Z';
const dup = (id: string, dLat: number, minutesAgo: number): PublicTag => ({
  id, point: { lat: DEMO_POINT.lat + dLat, lng: DEMO_POINT.lng }, status: 'open', createdAt: new Date(Date.parse(NOW) - minutesAgo * 60_000).toISOString(),
});

describe('R1 report with a photo', () => {
  it('retries a weak-connection failure once, then succeeds', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new TypeError('network')).mockResolvedValue('ok');
    const onRetry = vi.fn();
    await expect(withRetry(fn, { onRetry, sleep: async () => {} })).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledOnce();
  });
  it('gives up after one retry', async () => {
    const fn = vi.fn().mockRejectedValue(new TypeError('network'));
    await expect(withRetry(fn, { sleep: async () => {} })).rejects.toThrow('network');
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it('never retries a DataError: it is an answer, not a dropped connection', async () => {
    const fn = vi.fn().mockRejectedValue(new DataError('rate_limited'));
    await expect(withRetry(fn, { sleep: async () => {} })).rejects.toBeInstanceOf(DataError);
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('has a plain message for every error code, and none leaks the raw code', () => {
    const codes: DataErrorCode[] = ['rate_limited', 'outside_area', 'too_far', 'bad_transition', 'already_claimed', 'not_found', 'forbidden', 'not_implemented'];
    const seen = new Set(codes.map((c) => errorMessage(new DataError(c))));
    expect(seen.size).toBe(codes.length);
    for (const m of seen) expect(m).not.toMatch(/_/);
    expect(errorMessage(new DataError('rate_limited'))).toContain(String(RULES.reportRateLimitPerHour));
    expect(errorMessage(new Error('boom'))).toMatch(/try again/i);
  });
  it('shows the distance on too_far', () => {
    expect(errorMessage(new DataError('too_far', 'x', { distanceM: 62 }))).toContain('62 m');
  });
  it('demo location sits inside Williamsburg and inside a zone', () => {
    expect(insideDemoArea(DEMO_POINT)).toBe(true);
    expect(zoneFor(DEMO_POINT, ZONES)).toBeDefined();
  });
  it('demo controls show only in demo mode or development', () => {
    expect(isDemoEnabled('true', 'production')).toBe(true);
    expect(isDemoEnabled(undefined, 'development')).toBe(true);
    expect(isDemoEnabled(undefined, 'production')).toBe(false);
    expect(isDemoEnabled('false', 'production')).toBe(false);
  });
});

describe('R2 size and surface chips', () => {
  it('offers the PRD options', () => {
    expect(SIZE_CHIPS.map((c) => c.value)).toEqual(['small', 'large']);
    expect(SURFACE_CHIPS.map((c) => c.value)).toEqual(['sidewalk', 'tree_pit', 'grass', 'curb']);
  });
  it('marks the chosen chip with aria-pressed and a check, not colour alone', () => {
    const html = renderToStaticMarkup(createElement(ChipGroup, { legend: 'Size', options: SIZE_CHIPS, value: 'large', onChange: () => {} }));
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('✓ </span>Large');
    expect(html).toContain('h-11'); // 44 px
  });
});

describe('R3 duplicate card', () => {
  const point = DEMO_POINT;
  it('finds the nearest and words the summary with distance and age', () => {
    const near = dup('a', 0.00005, 40); // ~5.6 m
    const far = dup('b', 0.0001, 10);
    expect(nearestDuplicate(point, [far, near])?.tag.id).toBe('a');
    const s = duplicateSummary(point, [far, near], NOW);
    expect(s).toMatch(/6 m away, 40 min ago/);
    expect(s).toContain('Is it the same one?');
  });
  it('treats ruled-out tags as resolved, and new ones as unresolved', () => {
    const a = dup('a', 0.00005, 40);
    const b = dup('b', 0.00006, 5);
    expect(unresolvedDuplicates([a, b], new Set(['a'])).map((d) => d.id)).toEqual(['b']);
    expect(unresolvedDuplicates([a], new Set(['a']))).toEqual([]);
  });
  it('renders both choices as real buttons', () => {
    const html = renderToStaticMarkup(createElement(DuplicateCard, { point, dups: [dup('a', 0.00005, 40)], now: NOW, onSame: () => {}, onDifferent: () => {} }));
    expect(html).toContain('Already reported nearby');
    expect(html).toMatch(/<button[^>]*>Same one<\/button>/);
    expect(html).toMatch(/<button[^>]*>It’s a different one<\/button>/);
  });
});
