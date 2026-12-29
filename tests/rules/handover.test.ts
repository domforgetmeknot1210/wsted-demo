// The job sheet against eight weeks written out by hand, and what counts as permission.
import { describe, expect, it } from 'vitest';
import type { Handover, StatusEvent, Tag, TagStatus } from '@/lib/data/types';
import { cleanHandover, computeJobSheet, hasPermission, isLinkToken, linkOpen, newLinkToken } from '@/lib/rules/handover';

const NOW = '2027-02-10T17:00:00.000Z'; // a Wednesday; the week under way began on Monday, Feb 8
const building = { id: 'a', name: 'Building A' };
const handover: Handover = {
  id: 'h', buildingId: 'a', company: 'Clean Co', agreedBy: 'Sam', agreedOn: '2027-02-09', access: 'Ring the bell', minutesPerVisit: 45, feeDollars: 250,
  status: 'draft', steps: [], link: { hash: 'secret-hash', expiresAt: '2027-02-20T00:00:00.000Z' },
};
const tag = (id: string, x: Partial<Tag> = {}) => ({ id, point: { lat: 40.7, lng: -73.9, accuracyM: 9 }, h3: 'h', zoneId: 'z', live: true, buildingId: 'a', status: 'open', createdAt: '', reporterId: 'someone', ...x }) as Tag;
let n = 0;
const ev = (subjectId: string, to: TagStatus, at: string, meta?: Record<string, unknown>): StatusEvent => ({ id: `e${n++}`, subject: 'tag', subjectId, actorId: 'someone', from: null, to, at, meta });
const crew = { crew: true };
const tags = [tag('jan', { spotNumber: 1, size: 'small' }), tag('jan2'), tag('feb'), tag('now', { spotNumber: 4 }), tag('old'), tag('test', { test: true }), tag('no'), tag('other', { buildingId: 'b' })];
const events = [
  ev('old', 'reported', '2026-12-01T15:00:00.000Z', crew), // before the eight weeks, and still there
  ev('jan', 'reported', '2027-01-19T15:00:00.000Z', crew), ev('jan', 'cleaned', '2027-01-26T15:00:00.000Z', { ...crew, afterPhoto: true }), // cleaned the week after
  ev('jan2', 'reported', '2027-01-20T15:00:00.000Z'), ev('jan2', 'cleaned', '2027-01-26T16:00:00.000Z', { byAdmin: true, afterPhoto: true }), // a neighbor's
  ev('feb', 'reported', '2027-02-02T15:00:00.000Z', crew), ev('feb', 'not_cleanable', '2027-02-02T16:00:00.000Z', crew),
  ev('now', 'reported', '2027-02-09T15:00:00.000Z', crew),
  ev('test', 'reported', '2027-02-09T15:00:00.000Z', crew), ev('other', 'reported', '2027-02-09T15:00:00.000Z', crew),
  ev('no', 'reported', '2027-02-09T15:00:00.000Z'), ev('no', 'rejected', '2027-02-09T16:00:00.000Z'),
];

describe('the job sheet', () => {
  const { sheet, withPhotos } = computeJobSheet({ handover, building, tags, events, now: NOW });
  it('counts by week, from the first week with a spot', () => {
    expect([sheet.from, sheet.to]).toEqual(['2026-12-21', '2027-02-10']);
    expect(sheet.byWeek).toEqual([
      { monday: '2027-01-18', logged: 2, cleaned: 0 }, { monday: '2027-01-25', logged: 0, cleaned: 2 },
      { monday: '2027-02-01', logged: 1, cleaned: 0 }, { monday: '2027-02-08', logged: 1, cleaned: 0 },
    ]);
    expect(sheet.perWeek).toBe(1); // 3 spots over 3 finished weeks
    expect(sheet.cleaningDays).toBe(1);
  });
  it('lists each spot once, newest first, as it stands now', () => {
    expect(sheet.spots.map((s) => [s.loggedAt.slice(0, 10), s.state])).toEqual([['2027-02-09', 'street'], ['2027-02-02', 'not_cleanable'], ['2027-01-20', 'cleaned'], ['2027-01-19', 'cleaned']]);
    expect(sheet.spots[3]).toEqual({ point: { lat: 40.7, lng: -73.9 }, spotNumber: 1, size: 'small', loggedAt: '2027-01-19T15:00:00.000Z', cleanedAt: '2027-01-26T15:00:00.000Z', state: 'cleaned' });
  });
  it('asks only for the crew’s photos that are still kept', () => {
    expect(withPhotos.map(({ tagId, before, after }) => [tagId, before, after])).toEqual([['now', true, false], ['feb', true, false], ['jan', true, true]]);
  });
  it('never carries the fee, a person, an id or the link’s hash', () => {
    const text = JSON.stringify(sheet);
    for (const secret of ['250', 'Sam', 'someone', 'secret-hash', '"id"', 'tagId', 'accuracyM']) expect(text).not.toContain(secret);
  });
  it('takes the address and the average time from the building and its rounds, unless typed', () => {
    const there = { ...building, address: '1 Sample St', contact: 'Call Kim', notes: 'Door code 9911' };
    const round = (id: string, startedAt: string, minutes: number, x = {}) => ({ id, buildingId: 'a', crewId: 'someone', startedAt, finishedAt: new Date(Date.parse(startedAt) + minutes * 60_000).toISOString(), ...x });
    const rounds = [
      round('1', '2027-01-26T14:00:00.000Z', 40), round('2', '2027-02-02T14:00:00.000Z', 61), round('3', '2027-02-09T14:00:00.000Z', 900), // Finish forgotten: a visit with no time
      round('4', '2027-02-09T14:00:00.000Z', 5, { buildingId: 'b' }), round('5', '2027-02-09T14:00:00.000Z', 5, { test: true }), round('6', '2026-12-01T14:00:00.000Z', 5),
    ];
    const { where: _w, minutesPerVisit: _m, ...blank } = { ...handover, where: '' }; void _w; void _m;
    const filled = computeJobSheet({ handover: blank, building: there, tags, events, rounds, now: NOW }).sheet;
    expect(filled).toMatchObject({ where: '1 Sample St', minutesPerVisit: 51, timed: true, visits: 3 }); // (40 + 61) / 2, rounded
    expect(JSON.stringify(filled)).not.toMatch(/Kim|9911/);
    const typed = computeJobSheet({ handover: { ...handover, where: 'North side only' }, building: there, tags, events, rounds, now: NOW }).sheet;
    expect(typed).toMatchObject({ where: 'North side only', minutesPerVisit: 45, visits: 3 });
    expect(typed.timed).toBeUndefined();
  });
  it('gives no average before a week has finished', () => {
    const fresh = computeJobSheet({ handover, building, tags: [tag('now')], events: events.filter((e) => e.subjectId === 'now'), now: NOW }).sheet;
    expect([fresh.perWeek, fresh.byWeek.length]).toEqual([null, 1]);
    expect(computeJobSheet({ handover, building, tags: [], events: [], now: NOW }).sheet).toMatchObject({ perWeek: null, byWeek: [], spots: [] });
  });
});

describe('what an admin fills in', () => {
  const ok = { buildingId: 'a', company: ' Clean  Co ' };
  it('tidies it and leaves out what is empty', () => expect(cleanHandover({ ...ok, agreedBy: ' ', access: 'Side gate' }, NOW)).toEqual({ company: 'Clean Co', access: 'Side gate' }));
  it.each([[{ company: '' }], [{ company: 5 }], [{ company: 'x'.repeat(61) }], [{ agreedOn: '2027-02-11' }], [{ agreedOn: '2027-02-30' }], [{ access: 'x'.repeat(501) }], [{ minutesPerVisit: 0 }], [{ minutesPerVisit: 1.5 }], [{ feeDollars: -5 }], [{ feeDollars: '9' }]])('refuses %j', (bad) => {
    expect(cleanHandover({ ...ok, ...bad } as never, NOW)).toBeNull();
  });
  it('needs a name and a day before anything is shared', () => {
    expect(hasPermission(handover)).toBe(true);
    expect(hasPermission({ company: 'Clean Co', agreedBy: 'Sam' })).toBe(false);
    expect(linkOpen(handover, NOW)).toBe(true);
    expect(linkOpen(handover, '2027-02-20T00:00:00.000Z')).toBe(false);
    expect(linkOpen({ ...handover, agreedBy: undefined }, NOW)).toBe(false);
  });
  it('makes a token that can’t be guessed', () => {
    const made = new Set(Array.from({ length: 50 }, newLinkToken));
    expect(made.size).toBe(50);
    expect([...made].every(isLinkToken)).toBe(true);
  });
});
