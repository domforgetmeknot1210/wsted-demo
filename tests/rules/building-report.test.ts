// Hand-counted: every figure on the building report against a month written out by hand.
import { describe, expect, it } from 'vitest';
import type { Round, StatusEvent, Tag, TagStatus } from '@/lib/data/types';
import { beforeNextCheck, computeBuildingReport, isMonth, monthOf, periodDays, recentMonths, recentWeeks } from '@/lib/rules/buildingReport';

let place = 0; // each spot about 110 m from the next
const building = { id: 'a', name: 'Building A' };
const tag = (id: string, x: Partial<Tag> = {}) => ({ id, point: { lat: 40.71 + (place++) * 0.001, lng: -73.95 }, h3: 'h', zoneId: 'z', live: true, buildingId: 'a', status: 'open', createdAt: '', ...x }) as Tag;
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
    expect(r.rows[1]).toMatchObject({ spotNumber: 1, size: 'small', state: 'cleaned', minutesToClean: 60, afterPhoto: true });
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
  it('counts spots logged in each week of a month, cut to the month', () => {
    // January 2027 starts on a Friday. Logged: the 5th and 9th, the 12th, the 20th, the 28th.
    expect(computeBuildingReport({ building, period: '2027-01', tags, events }).weeks).toEqual([
      { from: '2027-01-01', to: '2027-01-03', logged: 0 }, { from: '2027-01-04', to: '2027-01-10', logged: 2 }, { from: '2027-01-11', to: '2027-01-17', logged: 1 },
      { from: '2027-01-18', to: '2027-01-24', logged: 1 }, { from: '2027-01-25', to: '2027-01-31', logged: 1 },
    ]);
    expect(computeBuildingReport({ building, period: '2027-01-04', tags, events }).weeks).toEqual([{ from: '2027-01-04', to: '2027-01-10', logged: 2 }]);
  });
  it('counts visits that started in the period at this building, tests left out', () => {
    const round = (id: string, startedAt: string, minutes: number, x: Partial<Round> = {}): Round => ({ id, buildingId: 'a', crewId: 'ana', startedAt, finishedAt: new Date(Date.parse(startedAt) + minutes * 60_000).toISOString(), ...x });
    const rounds = [
      round('1', jan(5), 60), round('2', jan(12), 45), round('3', jan(13), 600), round('b', jan(5), 60, { buildingId: 'b' }), round('t', jan(6), 60, { test: true }),
      round('newYear', '2027-01-01T04:30:00.000Z', 60), // still December in New York
    ];
    expect(computeBuildingReport({ building, period: '2027-01', tags, events, rounds }).visits).toEqual({ visits: 3, minutes: 105, untimed: 1 });
    expect(computeBuildingReport({ building, period: '2027-01-04', tags, events, rounds }).visits).toEqual({ visits: 1, minutes: 60, untimed: 0 });
  });
  it('finds where spots cluster among the ones in the report', () => {
    const close = tags.map((t) => (t.id === 'jan2' ? { ...t, point: tags[0].point } : t));
    expect(computeBuildingReport({ building, period: '2027-01', tags: close, events }).clusters).toEqual([[1, 3]]);
    expect(computeBuildingReport({ building, period: '2027-01', tags, events }).clusters).toEqual([]);
  });
  it('counts spots cleaned before the city’s next checking hour', () => {
    // jan1 was cleaned within the hour at 11 AM, jan2 at 1 PM the same day: both before 6 PM. The carried one waited for days.
    expect(computeBuildingReport({ building, period: '2027-01', tags, events }).cleanedBeforeCheck).toBe(2);
    expect(beforeNextCheck('2027-01-05T12:30:00.000Z', '2027-01-05T12:59:00.000Z')).toBe(true); // 7:30 to 7:59 AM
    expect(beforeNextCheck('2027-01-05T12:30:00.000Z', '2027-01-05T13:00:00.000Z')).toBe(false); // at 8 AM
    expect(beforeNextCheck('2027-01-05T22:00:00.000Z', '2027-01-05T23:30:00.000Z')).toBe(false); // 5 to 6:30 PM
    expect(beforeNextCheck('2027-01-06T00:30:00.000Z', '2027-01-06T12:30:00.000Z')).toBe(true); // overnight, 7:30 PM to 7:30 AM
    expect(beforeNextCheck('2027-07-05T11:30:00.000Z', '2027-07-05T12:00:00.000Z')).toBe(false); // summer time: 7:30 to 8 AM
  });
  it('is empty, not broken, for a quiet month', () => {
    expect(computeBuildingReport({ building, period: '2026-11', tags, events })).toMatchObject({ rows: [], logged: 0, cleaned: 0, medianMinutesToClean: null });
  });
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
