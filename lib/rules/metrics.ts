// Admin metrics from the PRD, computed from tags and events only (pure).
import type { Period, Profile, StatusEvent, Tag, Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { isOverdue, minutesToClean } from '@/lib/rules/sla';

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const inPeriod = (at: string, p: Period) => at >= p.from && at < p.to;

export interface Metrics {
  openNow: number;
  overdueNow: number;
  reports: number;
  cleaned: number;
  medianMinutesToClean: number | null;
  slaMet: number | null;
  notCleanableRate: number | null;
  volunteerShare: number | null;
}

export function computeMetrics(input: {
  tags: Tag[]; events: StatusEvent[]; zones: Zone[]; profiles: Profile[]; period: Period; now: string; zoneId?: string;
}): Metrics {
  const { zones, profiles, period, now, zoneId } = input;
  const tags = zoneId ? input.tags.filter((t) => t.zoneId === zoneId) : input.tags;
  const inZone = new Set(tags.map((t) => t.id));
  const events = zoneId ? input.events.filter((e) => e.subject !== 'tag' || inZone.has(e.subjectId)) : input.events;
  const zoneOf = new Map(zones.map((z) => [z.id, z]));
  const roleOf = new Map(profiles.map((p) => [p.id, p.role]));
  const byId = new Map(tags.map((t) => [t.id, t]));

  const reported = events.filter((e) => e.subject === 'tag' && e.to === 'reported' && inPeriod(e.at, period));
  const reports = reported.filter((e) => byId.get(e.subjectId)?.status !== 'rejected').length;

  const cleanedEvents = events.filter((e) => e.subject === 'tag' && e.to === 'cleaned' && inPeriod(e.at, period));
  const cleanedTags = cleanedEvents.map((e) => byId.get(e.subjectId)).filter((t): t is Tag => !!t);
  const mins = cleanedTags.map(minutesToClean).filter((m): m is number => m !== null);
  const met = cleanedTags.filter((t) => (minutesToClean(t) ?? Infinity) <= (zoneOf.get(t.zoneId)?.overdueMinutes ?? RULES.overdueMinutes));
  const byVolunteer = cleanedEvents.filter((e) => roleOf.get(e.actorId) === 'volunteer');

  const closedNC = events.filter((e) => e.subject === 'tag' && e.to === 'not_cleanable' && inPeriod(e.at, period)).length;
  const closedAll = cleanedEvents.length + closedNC;

  const active = tags.filter((t) => ['open', 'overdue', 'assigned', 'on_site'].includes(t.status));
  const overdueNow = tags.filter((t) => t.status === 'overdue' || isOverdue(t, zoneOf.get(t.zoneId), now)).length;

  return {
    openNow: active.length,
    overdueNow,
    reports,
    cleaned: cleanedEvents.length,
    medianMinutesToClean: median(mins),
    slaMet: cleanedTags.length ? met.length / cleanedTags.length : null,
    notCleanableRate: closedAll ? closedNC / closedAll : null,
    volunteerShare: cleanedEvents.length ? byVolunteer.length / cleanedEvents.length : null,
  };
}
