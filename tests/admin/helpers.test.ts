import { describe, expect, it } from 'vitest';
import {
  boundsFromCorners, csvFilename, fmtMin, heatOpacity, heatRange, heatRatio, HEAT_MAX_OPACITY, HEAT_MIN_OPACITY,
  isBox, jobLoad, normalizeRect, periodDays, periodFor, pickContractor, tagsInBounds,
} from '@/components/admin/helpers';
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
