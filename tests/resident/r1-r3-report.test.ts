// R1 (photo, GPS or pin, retry), R2 (chips), R3 (duplicates). Pure helpers and presentational pieces.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DataError } from '@/lib/data/errors';
import type { DataErrorCode } from '@/lib/data/errors';
import type { PublicTag } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { zoneFor, insideServiceArea } from '@/lib/rules/geo';
import { DEMO_SPOT, isDemoMode } from '@/lib/ui/demo';
import { ZONES } from '@/lib/geo/williamsburg';
import { ChipGroup, DuplicateCard, ErrorNote } from '@/components/resident/ui';
import {
  SIZE_CHIPS, SURFACE_CHIPS, duplicateSummary, errorMessage, nearestDuplicate, unresolvedDuplicates, withRetry,
} from '@/components/resident/helpers';

function residentFiles(dir = 'components/resident'): string[] {
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
  return [...walk(dir), ...walk('app/(resident)')];
}

const NOW = '2026-12-08T12:00:00.000Z';
const dup = (id: string, dLat: number, minutesAgo: number): PublicTag => ({
  id, point: { lat: DEMO_SPOT.lat + dLat, lng: DEMO_SPOT.lng }, status: 'open', createdAt: new Date(Date.parse(NOW) - minutesAgo * 60_000).toISOString(),
});

describe('R1 report with a photo', () => {
  it('retries a weak-connection failure once, then succeeds', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new TypeError('network')).mockResolvedValue('ok');
    const onRetry = vi.fn();
    await expect(withRetry(fn, { onRetry, sleep: async () => {} })).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledOnce();
  });
  it.each(['offline', 'server_error'] as const)('retries %s from the shared build once', async (code) => {
    const fn = vi.fn().mockRejectedValueOnce(new DataError(code)).mockResolvedValue('ok');
    const onRetry = vi.fn();
    await expect(withRetry(fn, { onRetry, sleep: async () => {} })).resolves.toBe('ok');
    expect(onRetry).toHaveBeenCalledOnce();
    expect(errorMessage(new DataError('offline'))).toMatch(/connection/i);
  });
  it('gives up after one retry', async () => {
    const fn = vi.fn().mockRejectedValue(new TypeError('network'));
    await expect(withRetry(fn, { sleep: async () => {} })).rejects.toThrow('network');
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it('never retries an answer from the server such as a limit: it is not a dropped connection', async () => {
    const fn = vi.fn().mockRejectedValue(new DataError('rate_limited'));
    await expect(withRetry(fn, { sleep: async () => {} })).rejects.toBeInstanceOf(DataError);
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('has a plain message for every error code, and none leaks the raw code', () => {
    const codes: DataErrorCode[] = ['rate_limited', 'outside_area', 'too_far', 'bad_transition', 'already_claimed', 'not_found', 'forbidden', 'not_implemented', 'offline', 'server_error'];
    const seen = new Set(codes.map((c) => errorMessage(new DataError(c))));
    expect(seen.size).toBe(codes.length);
    for (const m of seen) expect(m).not.toMatch(/_/);
    expect(errorMessage(new DataError('rate_limited'))).toContain(String(RULES.reportRateLimitPerHour));
    expect(errorMessage(new Error('boom'))).toMatch(/try again/i);
  });
  it('shows the distance on too_far', () => {
    expect(errorMessage(new DataError('too_far', 'x', { distanceM: 62 }))).toContain('62 m');
  });
  it('demo location is the shared DEMO_SPOT: inside Williamsburg and inside a zone', () => {
    expect(insideServiceArea(DEMO_SPOT)).toBe(true);
    expect(zoneFor(DEMO_SPOT, ZONES)).toBeDefined();
  });
  it('the admin side offers DEMO_SPOT, and the resident screens keep no private demo key or flag', () => {
    expect(readFileSync('components/admin/AdminShell.tsx', 'utf8')).toContain('target={DEMO_SPOT}');
    for (const f of residentFiles()) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/DEMO_POINT|nearPoint|isDemoEnabled|DEMO_ENABLED|wsted\.demoLoc/);
    }
  });
  it('demo controls show only in demo mode or development', () => {
    expect(isDemoMode('true', 'production')).toBe(true);
    expect(isDemoMode(undefined, 'development')).toBe(true);
    expect(isDemoMode(undefined, 'production')).toBe(false);
    expect(isDemoMode('false', 'development')).toBe(false);
  });
  it('a retaken photo revokes the old preview URL, and unmount revokes the last', () => {
    const report = readFileSync('app/(resident)/r/report/page.tsx', 'utf8');
    expect(report).toMatch(/if \(urlRef\.current\) URL\.revokeObjectURL\(urlRef\.current\);\s*urlRef\.current = file/);
    expect(report).toMatch(/useEffect\(\(\) => \(\) => \{ if \(urlRef\.current\) URL\.revokeObjectURL/);
  });
  it('goes from the map to the camera in one tap, and has one more button: Send', () => {
    const home = readFileSync('app/(resident)/r/page.tsx', 'utf8');
    const report = readFileSync('app/(resident)/r/report/page.tsx', 'utf8');
    expect(home).toMatch(/<PhotoButton [^\n]*leavePhoto\(f\); router\.push\('\/r\/report'\)[^\n]*Log waste<\/PhotoButton>/);
    expect(report).toContain("'Sending…' : 'Send'");
    expect(report).not.toMatch(/step|wizard|Next</i); // one screen, no extra step
  });
  it('shows errors in ink with an icon and the word Problem, never orange', () => {
    const html = renderToStaticMarkup(createElement(ErrorNote, null, 'Take a photo first.'));
    expect(html).toContain('role="alert"');
    expect(html).toContain('Problem: ');
    expect(html).toContain('<svg');
    expect(html).not.toMatch(/overdue|orange|C2410C/i);
    // The waste card's top level is the one orange fill on these screens (Dom, Dec 22); its words and bars say the same.
    for (const f of residentFiles().filter((x) => !x.endsWith('WasteCard.tsx'))) expect(readFileSync(f, 'utf8'), f).not.toMatch(/text-overdue|bg-overdue|border-overdue/);
  });
  it('keeps yellow for the brand band, primary actions and the active tab, not for decoration', () => {
    for (const f of residentFiles()) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/border-brand|border-action(?!-)|text-brand|text-action(?!-)|shadow-\[0_0_0_\d+px_rgba\(253,189,63/);
    }
  });
});

describe('R2 size and surface chips', () => {
  it('offers the PRD options', () => {
    expect(SIZE_CHIPS.map((c) => c.value)).toEqual(['small', 'medium', 'large']);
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
  const point = DEMO_SPOT;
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
