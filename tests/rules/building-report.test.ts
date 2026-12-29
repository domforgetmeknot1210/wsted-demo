// Hand-counted: every figure on the building report against a month written out by hand.
import { describe, expect, it } from 'vitest';
import type { StatusEvent, Tag, TagStatus } from '@/lib/data/types';
import { computeBuildingReport, photosKept, isMonth, monthOf, periodDays, recentMonths, recentWeeks } from '@/lib/rules/buildingReport';

const building = { id: 'a', name: 'Building A' };
const tag = (id: string, x: Partial<Tag> = {}) => ({ id, h3: 'h', zoneId: 'z', live: true, buildingId: 'a', status: 'open', createdAt: '', ...x }) as Tag;
let n = 0;
const ev = (subjectId: string, to: TagStatus, at: string, meta?: Record<string, unknown>): StatusEvent => ({ id: `e${n++}`, subject: 'tag', subjectId, actorId: 'admin', from: null, to, at, meta });

const tags = [
  tag('jan1', { spotNumber: 1, size: 'small', cleaning: 'easy' }), tag('jan2', { spotNumber: 2 }), tag('street', { spotNumber: 3 }), tag('late'),
  tag('carried'), tag('before'), tag('after'), tag('fake', { test: true }), tag('sample', { live: undefined }), tag('no'), tag('elsewhere', { buildingId: 'b' }), tag('gone'),
];
const jan = (d: number, h = 15) => `2027-01-${String(d).padStart(2, '0')}T${h}:00:00.000Z`;
const events = [
  ev('jan1', 'reported', jan(5)), ev('jan1', 'open', jan(5)), ev('jan1', 'cleaned', jan(5, 16), { afterPhoto: true }),
  ev('jan2', 'reported', jan(12)), ev('jan2', 'open', jan(12)), ev('jan2', 'cleaned', jan(12, 18)),
  ev('street', 'reported', jan(20)), ev('street', 'open', jan(20)),
  ev('late', 'reported', jan(28)), ev('late', 'open', jan(28)), ev('late', 'cleaned', '2027-02-02T15:00:00.000Z', { afterPhoto: true }),
  ev('carried', 'reported', '2026-12-30T15:00:00.000Z'), ev('carried', 'open', '2026-12-30T15:00:00.000Z'), ev('carried', 'cleaned', jan(5, 17), { afterPhoto: true }),
  ev('before', 'reported', '2026-12-01T15:00:00.000Z'), ev('before', 'cleaned', '2026-12-02T15:00:00.000Z'),
  ev('after', 'reported', '2027-02-01T15:00:00.000Z'),
  ev('fake', 'reported', jan(6)), ev('sample', 'reported', jan(6)), ev('elsewhere', 'reported', jan(6)),
  ev('no', 'reported', jan(7)), ev('no', 'open', jan(7)), ev('no', 'rejected', jan(8)),
  ev('gone', 'reported', jan(9)), ev('gone', 'open', jan(9)), ev('gone', 'not_cleanable', jan(9, 17)),
];

describe('the building report', () => {
  it('counts one building in one month', () => {
    const r = computeBuildingReport({ building, period: '2027-01', tags, events });
    expect(r.rows.map((x) => x.tagId)).toEqual(['carried', 'jan1', 'gone', 'jan2', 'street', 'late']);
    expect(r).toMatchObject({ logged: 5, alreadyThere: 1, cleaned: 3, stillThere: 2, notCleanable: 1, withAfterPhoto: 2, cleanupDays: ['2027-01-05', '2027-01-12'], medianMinutesToClean: 180 });
    expect(r.rows[1]).toMatchObject({ spotNumber: 1, size: 'small', state: 'cleaned', minutesToClean: 60, afterPhoto: true, byCrew: false });
  });
  it('shows a month as it ended: cleaned in February is still on the street in January', () => {
    const late = (month: string) => computeBuildingReport({ building, period: month, tags, events }).rows.find((r) => r.tagId === 'late');
    expect(late('2027-01')).toMatchObject({ state: 'street', minutesToClean: null, afterPhoto: false });
    expect(late('2027-01')).not.toHaveProperty('cleanedAt');
    expect(late('2027-02')).toMatchObject({ state: 'cleaned', afterPhoto: true });
  });
  it('counts a week the same way, Monday to Sunday', () => {
    const week = (period: string) => computeBuildingReport({ building, period, tags, events });
    expect(week('2027-01-04')).toMatchObject({ logged: 2, alreadyThere: 1, cleaned: 2, stillThere: 0, notCleanable: 1, cleanupDays: ['2027-01-05'] });
    expect(week('2027-01-11')).toMatchObject({ logged: 1, alreadyThere: 0, cleaned: 1, stillThere: 0, notCleanable: 0 });
    expect(week('2027-01-25')).toMatchObject({ logged: 1, alreadyThere: 1, cleaned: 0, stillThere: 2 });
    expect(week('2027-02-01')).toMatchObject({ logged: 1, alreadyThere: 2, cleaned: 1, stillThere: 2 }); // the late one is cleaned on Tuesday
  });
  it('is empty, not broken, for a quiet month', () => {
    expect(computeBuildingReport({ building, period: '2026-11', tags, events })).toMatchObject({ rows: [], logged: 0, cleaned: 0, medianMinutesToClean: null });
  });
});

it('crew photos last 30 days, an admin’s after photo one, and a resident’s before photo is never in a report', () => {
  const row = { loggedAt: '2027-01-01T12:00:00.000Z', cleanedAt: '2027-01-02T12:00:00.000Z', afterPhoto: true, byCrew: true, cleanedByCrew: true };
  expect(photosKept(row, '2027-01-30T12:00:00.000Z')).toEqual({ before: true, after: true });
  expect(photosKept(row, '2027-01-31T13:00:00.000Z')).toEqual({ before: false, after: true });
  expect(photosKept(row, '2027-02-02T13:00:00.000Z')).toEqual({ before: false, after: false });
  expect(photosKept({ ...row, byCrew: false, cleanedByCrew: false }, '2027-01-02T13:00:00.000Z')).toEqual({ before: false, after: true });
  expect(photosKept({ ...row, byCrew: false, cleanedByCrew: false }, '2027-01-04T12:00:00.000Z')).toEqual({ before: false, after: false });
  expect(photosKept({ ...row, afterPhoto: false }, '2027-01-03T12:00:00.000Z').after).toBe(false);
});

it('months are New York months', () => {
  expect(monthOf('2027-02-01T04:59:00.000Z')).toBe('2027-01');
  expect(monthOf('2027-02-01T05:00:00.000Z')).toBe('2027-02');
  expect(recentMonths('2027-02-01T04:59:00.000Z', 3)).toEqual(['2027-01', '2026-12', '2026-11']);
  expect(['2027-01', '2027-13', '2027-1', '', null].map(isMonth)).toEqual([true, false, false, false, false]);
});

it('weeks run from Monday to Sunday in New York, across months and years', () => {
  expect(periodDays('2026-12-28')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  expect(periodDays('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  expect(['2027-01-05', '2027-02-30', '2027-1-4', 'x', null].map(periodDays)).toEqual([null, null, null, null, null]);
  expect(recentWeeks('2027-01-04T04:59:00.000Z', 2)).toEqual(['2026-12-28', '2026-12-21']); // still Sunday night
  expect(recentWeeks('2027-01-04T05:00:00.000Z', 1)).toEqual(['2027-01-04']);
});
