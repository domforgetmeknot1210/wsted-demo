import { describe, expect, it } from 'vitest';
import {
  boundsFromCorners, COMMON_ERRORS, csvFilename, csvFilenameRange, dropoffSummary, errorText, fmtMin, HEAT_COLOR, periodFromDates, heatOpacity, heatRange, heatRatio, HEAT_MAX_OPACITY, HEAT_MIN_OPACITY,
  isBox, jobLoad, normalizeRect, periodDays, periodFor, pickContractor, tagsInBounds,
} from '@/components/admin/helpers';
import { TOKENS } from '@/lib/ui/tokens';
import type { Profile, Tag } from '@/lib/data/types';

const now = '2026-12-08T12:00:00.000Z';

describe('periods', () => {
  it('spans the chosen number of days ending now', () => {
    expect(periodFor('day', now).from).toBe('2026-12-07T12:00:00.000Z');
    expect(periodDays(periodFor('week', now))).toBe(7);
    expect(periodDays(periodFor('two_weeks', now))).toBe(14);
  });
  it('names the export file by period and date', () => {
    expect(csvFilename('two_weeks', now)).toBe('wsted-export-two-weeks-2026-12-08.csv');
    expect(csvFilename('day', now)).toBe('wsted-export-day-2026-12-08.csv');
  });
});

describe('heat scale', () => {
  it('maps min to the lightest and max to the darkest fill', () => {
    expect(heatOpacity(1, 1, 9)).toBeCloseTo(HEAT_MIN_OPACITY);
    expect(heatOpacity(9, 1, 9)).toBeCloseTo(HEAT_MAX_OPACITY);
    expect(heatOpacity(5, 1, 9)).toBeGreaterThan(HEAT_MIN_OPACITY);
  });
  it('handles a flat range and clamps', () => {
    expect(heatRatio(3, 3, 3)).toBe(1);
    expect(heatRatio(20, 0, 10)).toBe(1);
    expect(heatRatio(-5, 0, 10)).toBe(0);
    expect(heatRange([])).toEqual({ min: 0, max: 0 });
    expect(heatRange([4, 2, 9])).toEqual({ min: 2, max: 9 });
  });
});

describe('box select', () => {
  it('normalises a drag in any direction', () => {
    expect(normalizeRect({ x: 50, y: 40 }, { x: 10, y: 90 })).toEqual({ x: 10, y: 40, w: 40, h: 50 });
  });
  it('treats a tiny drag as a click', () => {
    expect(isBox(normalizeRect({ x: 5, y: 5 }, { x: 7, y: 8 }))).toBe(false);
    expect(isBox(normalizeRect({ x: 5, y: 5 }, { x: 50, y: 8 }))).toBe(true);
  });
  it('selects tags inside the corners, edges included', () => {
    const b = boundsFromCorners({ lng: -73.95, lat: 40.7 }, { lng: -73.96, lat: 40.72 });
    const tags = [
      { id: 'in', point: { lat: 40.71, lng: -73.955 } },
      { id: 'edge', point: { lat: 40.7, lng: -73.95 } },
      { id: 'out', point: { lat: 40.73, lng: -73.955 } },
    ];
    expect(tagsInBounds(tags, b)).toEqual(['in', 'edge']);
  });
});

const pro = (id: string, zoneId: string, onShift: boolean): Profile => ({ id, role: 'contractor', displayName: id, zoneId, onShift, reportCount: 0 });
const tag = (id: string, assigneeId: string | undefined, status: Tag['status']): Tag => ({
  id, point: { lat: 0, lng: 0 }, h3: 'x', zoneId: 'z1', status, reporterId: 'r', assigneeId, createdAt: now, duplicateCount: 0,
});

describe('auto-assign choice', () => {
  const crew = [pro('b', 'z1', true), pro('a', 'z1', true), pro('c', 'z1', false), pro('d', 'z2', true)];
  it('counts only live jobs', () => {
    const load = jobLoad([tag('1', 'a', 'assigned'), tag('2', 'a', 'cleaned'), tag('3', 'b', 'on_site')]);
    expect(load.get('a')).toBe(1);
    expect(load.get('b')).toBe(1);
  });
  it('picks the least loaded on-shift contractor in the zone', () => {
    expect(pickContractor({ zoneId: 'z1' }, crew, new Map([['a', 2]]))?.id).toBe('b');
  });
  it('breaks ties by id and skips off-shift or other zones', () => {
    expect(pickContractor({ zoneId: 'z1' }, crew, new Map())?.id).toBe('a');
    expect(pickContractor({ zoneId: 'z3' }, crew, new Map())).toBeUndefined();
  });
});

describe('format', () => {
  it('formats minutes', () => {
    expect(fmtMin(null)).toBe('–');
    expect(fmtMin(45)).toBe('45 m');
    expect(fmtMin(125)).toBe('2 h 05 m');
  });
});

describe('fmtMin rounding', () => {
  it('never shows 60 minutes', () => {
    expect(fmtMin(119.6)).toBe('2 h 00 m');
    expect(fmtMin(59.6)).toBe('1 h 00 m');
    expect(fmtMin(59.4)).toBe('59 m');
    expect(fmtMin(0)).toBe('0 m');
    expect(fmtMin(null)).toBe('–');
  });
});

describe('export range', () => {
  it('includes both end days', () => {
    const r = periodFromDates('2026-12-01', '2026-12-03', now);
    expect(r).toEqual({ period: { from: '2026-12-01T00:00:00.000Z', to: '2026-12-03T23:59:59.999Z' } });
    expect(csvFilenameRange('2026-12-01', '2026-12-03')).toBe('wsted-export-2026-12-01-to-2026-12-03.csv');
  });
  it('caps the end at now and rejects bad ranges', () => {
    expect(periodFromDates('2026-12-07', '2026-12-31', now)).toEqual({ period: { from: '2026-12-07T00:00:00.000Z', to: now } });
    expect(periodFromDates('2026-12-05', '2026-12-01', now)).toEqual({ error: 'order' });
    expect(periodFromDates('', '2026-12-01', now)).toEqual({ error: 'missing' });
    expect(periodFromDates('2027-01-01', '2027-01-02', now)).toEqual({ error: 'future' });
  });
});

describe('errorText', () => {
  it('uses the per-code sentence and never the raw message', () => {
    const e = Object.assign(new Error('raw db detail'), { code: 'forbidden' });
    expect(errorText(e, COMMON_ERRORS, 'x')).toBe(COMMON_ERRORS.forbidden);
    expect(errorText(new Error('raw db detail'), COMMON_ERRORS, 'Fallback.')).toBe('Fallback.');
    expect(errorText(null, {}, 'Fallback.')).toBe('Fallback.');
  });
});

describe('dropoff summary', () => {
  it('counts bags only from drops', () => {
    expect(dropoffSummary([
      { kind: 'drop', bags: 2 }, { kind: 'drop', bags: 1 }, { kind: 'full_report', bags: 0 }, { kind: 'serviced', bags: 9 },
    ])).toEqual({ bags: 3, drops: 2, fullReports: 1, services: 1 });
  });
});

describe('heat colour', () => {
  it('avoids the reserved hues', () => {
    expect(HEAT_COLOR).toBe(TOKENS.ink);
    expect([TOKENS.brand, TOKENS.overdue]).not.toContain(HEAT_COLOR);
  });
});
