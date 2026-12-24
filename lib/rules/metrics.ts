// Admin metrics and heat maps from the PRD (A3, A4), computed from the events table only (pure).
//
// Every figure traces back to tag events. Tag records are read only for whether a tag counts (not a test) and for
// attributes that never change after a report: id -> h3 and id -> zoneId. Created time, cleaned time and current status all come
// from events, so a stale tag record can never move a number.
//
// Definitions (SupabaseStore mirrors these in SQL; tag events are inner-joined to tags on subject_id):
// - counted      = real reports only: tests and samples (isTest, lib/rules/spots.ts) are left out of every figure.
// - created      = the tag's 'reported' event time (earliest if several).
// - cleaned      = the tag's 'cleaned' event time.
// - current      = the `to` of the tag's latest event: order by at, then lifecycle rank (STATUS_RANK),
//                  then id. The rank breaks ties such as 'reported' and 'open' written in the same instant.
// - rejected     = current status is 'rejected'; such tags drop out of report counts, volume and hot spots.
// - minutes to clean = cleaned - created, for cleaned events with a 'reported' event.
// - SLA met      = minutes to clean <= the tag's zone overdueMinutes (RULES.overdueMinutes if the zone is unknown).
// - in period    = period.from <= at < period.to.
import type { HeatCell, HeatmapLayer } from '@/lib/data/DataStore';
import type { Period, Profile, StatusEvent, Tag, TagStatus, Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { isTest } from '@/lib/rules/spots';
import { ACTIVE_TAG_STATUSES } from '@/lib/rules/stateMachine';

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const inPeriod = (at: string, p: Period) => at >= p.from && at < p.to;
const minutesBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 60_000;

/** Lifecycle order, used only to break ties between tag events with the same timestamp. */
export const STATUS_RANK: Record<TagStatus, number> = {
  reported: 0, open: 1, overdue: 2, assigned: 3, on_site: 4, cleaned: 5, not_cleanable: 5, rejected: 5,
};

export interface Metrics {
  openNow: number;
  overdueNow: number;
  reports: number;
  cleaned: number;
  medianMinutesToClean: number | null;
  slaMet: number | null;
  notCleanableRate: number | null;
  volunteerShare: number | null;
  cleanedByContractors: number;
  cleanedByVolunteers: number;
  /** H3 cells with reports on at least RULES.repeatHotspotDays distinct days in the period. */
  repeatHotspots: { h3: string; days: number }[];
}

/** What events say about one tag. `tag` carries only the fixed attributes (h3, zoneId). */
interface TagHistory {
  id: string;
  h3: string;
  zoneId: string;
  events: StatusEvent[]; // sorted oldest first
  reportedAt?: string;
  current: TagStatus;
}

const compareTagEvents = (a: StatusEvent, b: StatusEvent) =>
  (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)
  || STATUS_RANK[a.to as TagStatus] - STATUS_RANK[b.to as TagStatus]
  || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Groups tag events by tag. Tags with no events, and events for unknown tags, are left out. */
export function tagHistories(tags: Pick<Tag, 'id' | 'h3' | 'zoneId'>[], events: StatusEvent[]): TagHistory[] {
  const byTag = new Map<string, StatusEvent[]>();
  for (const e of events) {
    if (e.subject !== 'tag') continue;
    const list = byTag.get(e.subjectId);
    if (list) list.push(e); else byTag.set(e.subjectId, [e]);
  }
  const out: TagHistory[] = [];
  for (const t of tags) {
    const evs = byTag.get(t.id);
    if (!evs?.length) continue;
    evs.sort(compareTagEvents);
    out.push({
      id: t.id,
      h3: t.h3,
      zoneId: t.zoneId,
      events: evs,
      reportedAt: evs.find((e) => e.to === 'reported')?.at,
      current: evs[evs.length - 1].to as TagStatus,
    });
  }
  return out;
}

interface Cleanup { h: TagHistory; event: StatusEvent; minutes: number | null }

function cleanupsIn(histories: TagHistory[], period: Period): Cleanup[] {
  return histories.flatMap((h) => h.events
    .filter((e) => e.to === 'cleaned' && inPeriod(e.at, period))
    .map((event) => ({ h, event, minutes: h.reportedAt ? minutesBetween(h.reportedAt, event.at) : null })));
}

/** Reported events in the period, for tags that are not (now) rejected. */
function reportsIn(histories: TagHistory[], period: Period): { h: TagHistory; event: StatusEvent }[] {
  return histories
    .filter((h) => h.current !== 'rejected')
    .flatMap((h) => h.events.filter((e) => e.to === 'reported' && inPeriod(e.at, period)).map((event) => ({ h, event })));
}

export function computeMetrics(input: {
  tags: Tag[]; events: StatusEvent[]; zones: Zone[]; profiles: Profile[]; period: Period; now: string; zoneId?: string;
}): Metrics {
  const { zones, profiles, period, now, zoneId } = input;
  const tags = input.tags.filter((t) => !isTest(t) && (!zoneId || t.zoneId === zoneId));
  const histories = tagHistories(tags, input.events);
  const threshold = (zid: string) => zones.find((z) => z.id === zid)?.overdueMinutes ?? RULES.overdueMinutes;
  const roleOf = new Map(profiles.map((p) => [p.id, p.role]));

  const reported = reportsIn(histories, period);

  const cleanups = cleanupsIn(histories, period);
  const timed = cleanups.filter((c): c is Cleanup & { minutes: number } => c.minutes !== null);
  const met = timed.filter((c) => c.minutes <= threshold(c.h.zoneId));
  // Volunteers by actor role; every other actor (contractor, or an admin closing a job) counts as contractor
  // work, so the split always adds up to `cleaned`.
  const byVolunteers = cleanups.filter((c) => roleOf.get(c.event.actorId) === 'volunteer').length;

  const notCleanable = histories.reduce(
    (n, h) => n + h.events.filter((e) => e.to === 'not_cleanable' && inPeriod(e.at, period)).length, 0,
  );
  const closed = cleanups.length + notCleanable;

  const active = histories.filter((h) => ACTIVE_TAG_STATUSES.includes(h.current));
  const overdueNow = active.filter((h) => h.current === 'overdue'
    || (h.current === 'open' && !!h.reportedAt && minutesBetween(h.reportedAt, now) > threshold(h.zoneId))).length;

  return {
    openNow: active.length,
    overdueNow,
    reports: reported.length,
    cleaned: cleanups.length,
    medianMinutesToClean: median(timed.map((c) => c.minutes)),
    slaMet: timed.length ? met.length / timed.length : null,
    notCleanableRate: closed ? notCleanable / closed : null,
    volunteerShare: cleanups.length ? byVolunteers / cleanups.length : null,
    cleanedByContractors: cleanups.length - byVolunteers,
    cleanedByVolunteers: byVolunteers,
    repeatHotspots: repeatHotspots(reported),
  };
}

const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: RULES.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Distinct report days (New York date of the 'reported' event) per hex, at least RULES.repeatHotspotDays. */
function repeatHotspots(reported: { h: TagHistory; event: StatusEvent }[]) {
  const days = new Map<string, Set<string>>();
  for (const { h, event } of reported) {
    const set = days.get(h.h3) ?? new Set<string>();
    set.add(localDay.format(new Date(event.at)));
    days.set(h.h3, set);
  }
  return [...days]
    .filter(([, d]) => d.size >= RULES.repeatHotspotDays)
    .map(([h3, d]) => ({ h3, days: d.size }))
    .sort((a, b) => b.days - a.days || (a.h3 < b.h3 ? -1 : 1));
}

/**
 * One heat map layer, as rows of { h3, value } sorted by h3.
 * - volume: reports per hex in the period, leaving out tags whose current status is rejected.
 * - cleanups: cleaned events per hex in the period.
 * - median_minutes: median minutes from report to cleaned per hex, over cleanups in the period;
 *   only hexes with at least RULES.minCleanupsForHexMedian timed cleanups.
 */
export function computeHeatmap(
  layer: HeatmapLayer,
  input: { tags: Pick<Tag, 'id' | 'h3' | 'zoneId' | 'live' | 'test'>[]; events: StatusEvent[]; period: Period },
): HeatCell[] {
  const histories = tagHistories(input.tags.filter((t) => !isTest(t)), input.events);
  const cells = new Map<string, number[]>();
  const push = (h3: string, v: number) => {
    const list = cells.get(h3);
    if (list) list.push(v); else cells.set(h3, [v]);
  };

  if (layer === 'volume') {
    reportsIn(histories, input.period).forEach(({ h }) => push(h.h3, 1));
  } else if (layer === 'cleanups') {
    cleanupsIn(histories, input.period).forEach(({ h }) => push(h.h3, 1));
  } else {
    cleanupsIn(histories, input.period).forEach(({ h, minutes }) => { if (minutes !== null) push(h.h3, minutes); });
  }

  return [...cells]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .flatMap(([h3, vs]) => {
      if (layer !== 'median_minutes') return [{ h3, value: vs.length }];
      return vs.length >= RULES.minCleanupsForHexMedian ? [{ h3, value: median(vs)! }] : [];
    });
}
