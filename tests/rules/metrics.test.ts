import { describe, expect, it } from 'vitest';
import { computeHeatmap, computeMetrics, median } from '@/lib/rules/metrics';
import { RULES } from '@/lib/rules/config';
import { ACTIVE_TAG_STATUSES } from '@/lib/rules/stateMachine';
import { DEMO_NOW, generateSeed } from '@/lib/seed';
import type { Profile, StatusEvent, Tag, TagStatus, Zone } from '@/lib/data/types';

// Hand-counted fixture. Period: 7 Dec (UTC), now 7 Dec 20:00.
// Zone z1 overdue after 360 min, zone z2 after 120 min. Hexes h1, h2, h3.
//
// tag zone hex  events (7 Dec unless noted)                          counts toward
// a   z1   h1   rep 08:00 ... cleaned 09:00 by c1      (60 min)      report, cleanup, SLA met
// b   z1   h1   rep 08:00, overdue 14:00 ... cleaned 16:00 c1 (480)  report, cleanup, SLA missed
// c   z1   h1   rep 10:00 ... cleaned 12:00 by v1      (120 min)     report, cleanup, SLA met, volunteer
// d   z1   h2   rep 11:00, open 11:02                                report, open, overdue by time (9 h)
// e   z2   h2   rep 18:30, open 18:32                                report, open, not overdue (90 < 120)
// f   z1   h2   rep 12:00 ... cleaned 13:30 by admin   (90 min)      report, cleanup, SLA met, contractor side
//                RECORD DISAGREES: says open, created 6 Dec 00:00, no cleanedAt. Events win.
// g   z1   h3   rep 09:00, rejected 09:30                            nothing (rejected). Record says open.
// h   z2   h3   rep 07:00 ... not_cleanable 08:30                    report, not cleanable
// i   z2   h3   rep 6 Dec 22:00 ... cleaned 01:00 by v1 (180 min)    cleanup, SLA missed (z2), volunteer
// j   z1   h1   rep 6 Dec 10:00, overdue 6 Dec 16:00                 open, overdue (status)
// k   z2   h2   rep 19:00, open 19:02, assigned 19:30 c1             report, open
// l   z2   h3   rep 02:00 ... cleaned 03:00 by c1      (60 min)      report, cleanup, SLA met
const zones: Zone[] = [
  { id: 'z1', name: 'Z1', polygon: [], overdueMinutes: 360 },
  { id: 'z2', name: 'Z2', polygon: [], overdueMinutes: 120 },
];
const profiles: Profile[] = [
  { id: 'c1', role: 'contractor', displayName: 'C', reportCount: 0 },
  { id: 'v1', role: 'volunteer', displayName: 'V', reportCount: 0 },
  { id: 'admin', role: 'admin', displayName: 'A', reportCount: 0 },
  { id: 'r', role: 'resident', displayName: 'R', reportCount: 0 },
];

const D7 = (hm: string) => `2026-12-07T${hm}:00.000Z`;
const D6 = (hm: string) => `2026-12-06T${hm}:00.000Z`;
const PERIOD = { from: D7('00:00'), to: '2026-12-08T00:00:00.000Z' };
const NOW = D7('20:00');

const tag = (id: string, zoneId: string, h3: string, status: TagStatus, createdAt: string, cleanedAt?: string): Tag => ({
  id, point: { lat: 0, lng: 0 }, h3, zoneId, status, reporterId: 'r', createdAt, cleanedAt, duplicateCount: 0, live: true,
});

/** A trail of events for one tag: [status, at, actor?] steps, from 'reported'. */
function trail(id: string, steps: [TagStatus, string, string?][]): StatusEvent[] {
  return steps.map(([to, at, actor], n) => ({
    id: `ev_${id}_${n}`, subject: 'tag', subjectId: id, actorId: actor ?? 'admin',
    from: n ? steps[n - 1][0] : null, to, at,
  }));
}

const tags: Tag[] = [
  tag('a', 'z1', 'h1', 'cleaned', D7('08:00'), D7('09:00')),
  tag('b', 'z1', 'h1', 'cleaned', D7('08:00'), D7('16:00')),
  tag('c', 'z1', 'h1', 'cleaned', D7('10:00'), D7('12:00')),
  tag('d', 'z1', 'h2', 'open', D7('11:00')),
  tag('e', 'z2', 'h2', 'open', D7('18:30')),
  tag('f', 'z1', 'h2', 'open', D6('00:00')), // stale record
  tag('g', 'z1', 'h3', 'open', D7('09:00')), // stale record
  tag('h', 'z2', 'h3', 'not_cleanable', D7('07:00')),
  tag('i', 'z2', 'h3', 'cleaned', D6('22:00'), D7('01:00')),
  tag('j', 'z1', 'h1', 'overdue', D6('10:00')),
  tag('k', 'z2', 'h2', 'assigned', D7('19:00')),
  tag('l', 'z2', 'h3', 'cleaned', D7('02:00'), D7('03:00')),
];

const events: StatusEvent[] = [
  ...trail('a', [['reported', D7('08:00'), 'r'], ['open', D7('08:02')], ['assigned', D7('08:20'), 'c1'], ['on_site', D7('08:40'), 'c1'], ['cleaned', D7('09:00'), 'c1']]),
  ...trail('b', [['reported', D7('08:00'), 'r'], ['open', D7('08:02')], ['overdue', D7('14:00'), 'system'], ['assigned', D7('14:30'), 'c1'], ['on_site', D7('15:00'), 'c1'], ['cleaned', D7('16:00'), 'c1']]),
  ...trail('c', [['reported', D7('10:00'), 'r'], ['open', D7('10:02')], ['assigned', D7('10:30'), 'v1'], ['on_site', D7('11:00'), 'v1'], ['cleaned', D7('12:00'), 'v1']]),
  ...trail('d', [['reported', D7('11:00'), 'r'], ['open', D7('11:02')]]),
  ...trail('e', [['reported', D7('18:30'), 'r'], ['open', D7('18:32')]]),
  ...trail('f', [['reported', D7('12:00'), 'r'], ['open', D7('12:02')], ['assigned', D7('12:30'), 'admin'], ['on_site', D7('13:00'), 'admin'], ['cleaned', D7('13:30'), 'admin']]),
  ...trail('g', [['reported', D7('09:00'), 'r'], ['rejected', D7('09:30')]]),
  ...trail('h', [['reported', D7('07:00'), 'r'], ['open', D7('07:02')], ['assigned', D7('07:30'), 'c1'], ['not_cleanable', D7('08:30'), 'c1']]),
  ...trail('i', [['reported', D6('22:00'), 'r'], ['open', D6('22:02')], ['assigned', D6('23:00'), 'v1'], ['on_site', D7('00:30'), 'v1'], ['cleaned', D7('01:00'), 'v1']]),
  ...trail('j', [['reported', D6('10:00'), 'r'], ['open', D6('10:02')], ['overdue', D6('16:00'), 'system']]),
  ...trail('k', [['reported', D7('19:00'), 'r'], ['open', D7('19:02')], ['assigned', D7('19:30'), 'c1']]),
  ...trail('l', [['reported', D7('02:00'), 'r'], ['open', D7('02:02')], ['assigned', D7('02:10'), 'c1'], ['on_site', D7('02:30'), 'c1'], ['cleaned', D7('03:00'), 'c1']]),
  // A drop-off event: never counted by tag metrics.
  { id: 'ev_d1', subject: 'dropoff', subjectId: 'd1', actorId: 'r', from: 'available', to: 'full', at: D7('10:00') },
];

const base = { tags, events, zones, profiles, period: PERIOD, now: NOW };

describe('median', () => {
  it('handles odd, even and empty lists', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('computeMetrics (all zones)', () => {
  const m = computeMetrics(base);

  it('counts reports in the period, leaving out rejected tags and reports before it', () => {
    // a b c d e f h k l; not g (rejected), not i or j (reported 6 Dec)
    expect(m.reports).toBe(9);
  });
  it('counts cleaned events in the period, including one reported the day before', () => {
    expect(m.cleaned).toBe(6); // a b c f i l
  });
  it('takes the median of 60, 60, 90, 120, 180, 480 minutes', () => {
    expect(m.medianMinutesToClean).toBe(105);
  });
  it('measures SLA against each tag zone threshold', () => {
    // met: a 60<=360, c 120<=360, f 90<=360, l 60<=120; missed: b 480>360, i 180>120
    expect(m.slaMet).toBeCloseTo(4 / 6);
  });
  it('splits cleanups by the actor of the cleaned event; admin cleanups count on the contractor side', () => {
    expect(m.cleanedByVolunteers).toBe(2); // c i
    expect(m.cleanedByContractors).toBe(4); // a b l by c1, f by admin
    expect(m.cleanedByContractors + m.cleanedByVolunteers).toBe(m.cleaned);
    expect(m.volunteerShare).toBeCloseTo(2 / 6);
  });
  it('rates not cleanable against all closures in the period', () => {
    expect(m.notCleanableRate).toBeCloseTo(1 / 7); // h / (6 cleaned + h)
  });
  it('reads open and overdue right now from each tag latest event', () => {
    expect(m.openNow).toBe(4); // d e j k (f record says open, events say cleaned)
    expect(m.overdueNow).toBe(2); // d open 540 min > 360; j status overdue. e is 90 min < 120
  });
  it('finds no repeat hot spots in a single day', () => {
    expect(m.repeatHotspots).toEqual([]);
  });
});

describe('computeMetrics: events win over a stale tag record', () => {
  it('ignores the record status, createdAt and cleanedAt of tag f', () => {
    const onlyF = computeMetrics({ ...base, tags: tags.filter((t) => t.id === 'f') });
    expect(onlyF).toMatchObject({
      reports: 1, cleaned: 1, medianMinutesToClean: 90, slaMet: 1, openNow: 0, overdueNow: 0,
    });
  });
  it('drops tag g as rejected although its record says open', () => {
    const onlyG = computeMetrics({ ...base, tags: tags.filter((t) => t.id === 'g') });
    expect(onlyG).toMatchObject({ reports: 0, openNow: 0, overdueNow: 0 });
  });
  it('gives the same answer when every tag record is blanked', () => {
    const blank = tags.map((t) => ({ ...t, status: 'reported' as TagStatus, createdAt: '2000-01-01T00:00:00.000Z', cleanedAt: undefined }));
    expect(computeMetrics({ ...base, tags: blank })).toEqual(computeMetrics(base));
  });
  it('counts nothing for a tag that has no events', () => {
    const ghost = tag('ghost', 'z1', 'h1', 'open', D7('01:00'));
    expect(computeMetrics({ ...base, tags: [...tags, ghost] })).toEqual(computeMetrics(base));
  });
});

describe('computeMetrics: latest event ties', () => {
  it('takes open as current when reported and open share a timestamp, whatever the row order', () => {
    const t = [tag('x', 'z1', 'h1', 'reported', D7('05:00'))];
    const evs = trail('x', [['reported', D7('05:00'), 'r'], ['open', D7('05:00')]]).reverse();
    const m = computeMetrics({ ...base, tags: t, events: evs, now: D7('06:00') });
    expect(m.openNow).toBe(1);
    expect(m.reports).toBe(1);
  });
});

describe('computeMetrics (zone filter)', () => {
  const m = computeMetrics({ ...base, zoneId: 'z2' });
  it('counts only z2 tags: e h i k l', () => {
    expect(m.reports).toBe(4); // e h k l
    expect(m.cleaned).toBe(2); // i l
    expect(m.medianMinutesToClean).toBe(120); // (180 + 60) / 2
    expect(m.slaMet).toBeCloseTo(1 / 2);
    expect(m.notCleanableRate).toBeCloseTo(1 / 3);
    expect(m.cleanedByVolunteers).toBe(1);
    expect(m.cleanedByContractors).toBe(1);
    expect(m.openNow).toBe(2); // e k
    expect(m.overdueNow).toBe(0);
  });
  it('returns nulls, not zeros, for rates with nothing to divide', () => {
    const empty = computeMetrics({ ...base, zoneId: 'nowhere' });
    expect(empty).toEqual({
      openNow: 0, overdueNow: 0, reports: 0, cleaned: 0, medianMinutesToClean: null, slaMet: null,
      notCleanableRate: null, volunteerShare: null, cleanedByContractors: 0, cleanedByVolunteers: 0, repeatHotspots: [],
    });
  });
});

describe('repeat hot spots', () => {
  // Hex hx: reports on 1, 2, 3, 4 Dec, plus a second on 4 Dec (same day counts once) = 4 days.
  // Hex hy: reports on 1, 2, 3 Dec, plus a rejected one on 5 Dec = 3 days (rejected left out).
  // Hex hz: reports on 1 to 5 Dec, but the 1 Dec one is before the period = 4 days.
  const spots: [string, string, string][] = [
    ['x1', 'hx', '01'], ['x2', 'hx', '02'], ['x3', 'hx', '03'], ['x4', 'hx', '04'], ['x5', 'hx', '04'],
    ['y1', 'hy', '01'], ['y2', 'hy', '02'], ['y3', 'hy', '03'], ['y4', 'hy', '05'],
    ['z1', 'hz', '01'], ['z2', 'hz', '02'], ['z3', 'hz', '03'], ['z4', 'hz', '04'], ['z5', 'hz', '05'],
  ];
  const at = (day: string) => `2026-12-${day}T09:00:00.000Z`;
  const hsTags = spots.map(([id, h3, day]) => tag(id, 'z1', h3, 'open', at(day)));
  const hsEvents = spots.flatMap(([id, , day]) => trail(id, id === 'y4'
    ? [['reported', at(day), 'r'], ['rejected', at(day).replace('09:', '10:')]]
    : [['reported', at(day), 'r'], ['open', at(day).replace('09:00', '09:02')]]));
  const run = (from: string) => computeMetrics({
    tags: hsTags, events: hsEvents, zones, profiles, period: { from, to: '2026-12-08T00:00:00.000Z' }, now: NOW,
  });

  it(`lists hexes with reports on at least ${RULES.repeatHotspotDays} distinct days, most days first`, () => {
    expect(RULES.repeatHotspotDays).toBe(4);
    expect(run('2026-12-01T00:00:00.000Z').repeatHotspots).toEqual([{ h3: 'hz', days: 5 }, { h3: 'hx', days: 4 }]);
  });
  it('counts New York days: 6 PM and 8 PM on one winter evening are one day', () => {
    // 23:00Z and 01:00Z the next day are the same evening in New York (UTC-5 in December).
    const evenings = ['01', '02'].flatMap((d) => [`2026-12-${d}T23:00:00.000Z`, `2026-12-0${Number(d) + 1}T01:00:00.000Z`]);
    const t = evenings.map((at, i) => tag(`n${i}`, 'z1', 'hn', 'open', at));
    const e = evenings.flatMap((at, i) => trail(`n${i}`, [['reported', at, 'r']]));
    const more = ['04', '05'].map((d) => `2026-12-${d}T17:00:00.000Z`);
    const spots = (ats: string[]) => computeMetrics({ zones, profiles, period: { from: '2026-12-01T00:00:00.000Z', to: '2026-12-08T00:00:00.000Z' }, now: NOW,
      tags: [...t, ...ats.map((at, i) => tag(`m${i}`, 'z1', 'hn', 'open', at))], events: [...e, ...ats.flatMap((at, i) => trail(`m${i}`, [['reported', at, 'r']]))] }).repeatHotspots;
    expect(spots(more.slice(0, 1))).toEqual([]); // 1, 2 and 4 Dec; in UTC it would look like four days
    expect(spots(more)).toEqual([{ h3: 'hn', days: 4 }]);
  });
  it('counts only days inside the period', () => {
    expect(run('2026-12-02T00:00:00.000Z').repeatHotspots).toEqual([{ h3: 'hz', days: 4 }]);
  });
});

describe('tests and samples are never counted', () => {
  const layers = ['volume', 'cleanups', 'median_minutes'] as const;
  const zero = { openNow: 0, overdueNow: 0, reports: 0, cleaned: 0, medianMinutesToClean: null, slaMet: null, notCleanableRate: null, repeatHotspots: [] };
  it.each([['a report marked as a test', { live: true, test: true }], ['a generated sample', { live: undefined }]])('leaves out %s', (_name, over) => {
    const off = tags.map((t) => ({ ...t, ...over }));
    expect(computeMetrics({ ...base, tags: off })).toMatchObject(zero);
    for (const l of layers) expect(computeHeatmap(l, { tags: off, events, period: PERIOD })).toEqual([]);
  });
  it('a test next to real reports moves no number', () => {
    const extra = { ...tag('t', 'z1', 'h1', 'cleaned', D7('08:00'), D7('08:10')), test: true };
    const evs = [...events, ...trail('t', [['reported', D7('08:00'), 'r'], ['open', D7('08:01')], ['cleaned', D7('08:10'), 'admin']])];
    expect(computeMetrics({ ...base, tags: [...tags, extra], events: evs })).toEqual(computeMetrics(base));
    for (const l of layers) expect(computeHeatmap(l, { tags: [...tags, extra], events: evs, period: PERIOD })).toEqual(computeHeatmap(l, { tags, events, period: PERIOD }));
  });
  it('a sample an admin marked as real does count', () => {
    expect(computeMetrics({ ...base, tags: tags.map((t) => ({ ...t, live: undefined, test: false })) })).toEqual(computeMetrics(base));
  });
});

describe('computeHeatmap', () => {
  const layer = (l: 'volume' | 'cleanups' | 'median_minutes') => computeHeatmap(l, { tags, events, period: PERIOD });

  it('volume: reports per hex in the period, rejected left out', () => {
    // h1: a b c (j reported 6 Dec). h2: d e f k. h3: h l (g rejected, i reported 6 Dec)
    expect(layer('volume')).toEqual([{ h3: 'h1', value: 3 }, { h3: 'h2', value: 4 }, { h3: 'h3', value: 2 }]);
  });
  it('cleanups: cleaned events per hex in the period, counted from events (f record says open)', () => {
    expect(layer('cleanups')).toEqual([{ h3: 'h1', value: 3 }, { h3: 'h2', value: 1 }, { h3: 'h3', value: 2 }]);
  });
  it(`median_minutes: only hexes with ${RULES.minCleanupsForHexMedian}+ cleanups`, () => {
    expect(RULES.minCleanupsForHexMedian).toBe(3);
    // h1: 60, 480, 120 -> 120. h2 has 1 cleanup, h3 has 2: left out.
    expect(layer('median_minutes')).toEqual([{ h3: 'h1', value: 120 }]);
  });
  it('a third cleanup brings a hex onto the median layer', () => {
    const m = tag('m', 'z2', 'h3', 'reported', D7('04:00'));
    const extra = trail('m', [['reported', D7('04:00'), 'r'], ['open', D7('04:02')], ['assigned', D7('04:10'), 'c1'], ['on_site', D7('04:20'), 'c1'], ['cleaned', D7('06:00'), 'c1']]);
    const cells = computeHeatmap('median_minutes', { tags: [...tags, m], events: [...events, ...extra], period: PERIOD });
    expect(cells).toEqual([{ h3: 'h1', value: 120 }, { h3: 'h3', value: 120 }]); // h3: 60, 120, 180
  });
  it('uses events only: blanking tag records changes nothing', () => {
    const blank = tags.map((t) => ({ ...t, status: 'open' as TagStatus, createdAt: '2000-01-01T00:00:00.000Z', cleanedAt: undefined }));
    for (const l of ['volume', 'cleanups', 'median_minutes'] as const) {
      expect(computeHeatmap(l, { tags: blank, events, period: PERIOD })).toEqual(layer(l));
    }
  });
  it('agrees with the metrics totals', () => {
    const m = computeMetrics(base);
    expect(layer('volume').reduce((s, c) => s + c.value, 0)).toBe(m.reports);
    expect(layer('cleanups').reduce((s, c) => s + c.value, 0)).toBe(m.cleaned);
  });
});

describe('on the demo seed', () => {
  const samples = generateSeed({ now: DEMO_NOW });
  const seed = { ...samples, tags: samples.tags.map((t) => ({ ...t, live: true })) }; // as if real: samples are never counted
  const period = { from: new Date(Date.parse(DEMO_NOW) - 14 * 86_400_000).toISOString(), to: DEMO_NOW };
  const run = (zoneId?: string) => computeMetrics({ ...seed, period, now: DEMO_NOW, zoneId });

  it('South Side meets its SLA less often than North Side', () => {
    const north = run('north-side').slaMet!;
    const south = run('south-side').slaMet!;
    expect(north).not.toBeNull();
    expect(south).toBeLessThan(north);
  });
  it('splits every cleanup between contractors and volunteers', () => {
    const m = run();
    expect(m.cleaned).toBeGreaterThan(0);
    expect(m.cleanedByContractors + m.cleanedByVolunteers).toBe(m.cleaned);
  });
  it('agrees with the seed tag records where they are consistent', () => {
    const m = run();
    expect(m.openNow).toBe(seed.tags.filter((t) => ACTIVE_TAG_STATUSES.includes(t.status)).length);
    expect(m.cleaned).toBe(seed.tags.filter((t) => t.cleanedAt && t.cleanedAt >= period.from && t.cleanedAt < period.to).length);
    expect(computeHeatmap('cleanups', { tags: seed.tags, events: seed.events, period }).reduce((s, c) => s + c.value, 0)).toBe(m.cleaned);
  });
});
