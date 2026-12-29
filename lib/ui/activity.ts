// Plain sentences for the admin Live log: one per status change, in the words people use.
import type { Dropoff, Profile, StatusEvent, Tag, Zone } from '@/lib/data/types';
import { isTest } from '@/lib/rules/spots';
import { CLOSED_REASON_WORDS, REJECT_REASON_WORDS, tagDetails } from './status';

export interface ActivityContext {
  tags: Map<string, Tag>;
  dropoffs: Map<string, Dropoff>;
  people: Map<string, Profile>;
  zones: Map<string, Zone>;
}

export interface ActivityLine {
  id: string;
  at: string;
  /** Who did it, by name; "System" for timers. */
  who: string;
  /** What happened, as a short sentence. */
  what: string;
  /** Where: zone and details. */
  where: string;
  tagId?: string;
  /** A real report made through the app (not generated demo data). */
  live: boolean;
  /** Real waste reported from a phone: live, and not a test. */
  real: boolean;
  /** What this row adds to the counts at the top. A test, a sample or a rejected report adds nothing. */
  counts?: 'report' | 'cleanup';
  /** Shown in orange (overdue only). */
  overdue: boolean;
  /** The report itself: the row that can carry the resident's photo. */
  isReport: boolean;
  /** The crew went ahead without the distance check: worth a look. */
  checkLocation: boolean;
}

const minutes = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 60_000);
const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`);

/** Real reports and real cleanups among these rows. */
export const realCounts = (lines: Pick<ActivityLine, 'counts'>[]) => ({
  reports: lines.filter((l) => l.counts === 'report').length,
  cleaned: lines.filter((l) => l.counts === 'cleanup').length,
});

export function activityLine(e: StatusEvent, ctx: ActivityContext): ActivityLine {
  const t = e.subject === 'tag' ? ctx.tags.get(e.subjectId) : undefined;
  const real = !!t?.live && !isTest(t);
  const counts = !real || t?.status === 'rejected' ? undefined : e.to === 'reported' ? 'report' : e.to === 'cleaned' ? 'cleanup' : undefined;
  return { ...describe(e, ctx), real, counts };
}

function describe(e: StatusEvent, ctx: ActivityContext): Omit<ActivityLine, 'real' | 'counts'> {
  const person = ctx.people.get(e.actorId);
  const who = e.actorId === 'system' ? 'System' : person?.displayName ?? 'Someone';
  const base = { id: e.id, at: e.at, who, overdue: false, isReport: false, checkLocation: e.meta?.locationDisputed === true };

  if (e.subject === 'dropoff') {
    const d = ctx.dropoffs.get(e.subjectId);
    const what = e.to === 'full' ? 'reported a drop-off full' : e.to === 'available' ? (e.from === 'full' ? 'emptied a drop-off' : 'put a drop-off back in service') : 'took a drop-off out of service';
    return { ...base, what, where: d?.name ?? 'Drop-off', live: false };
  }

  const t = ctx.tags.get(e.subjectId);
  const zone = t ? ctx.zones.get(t.zoneId)?.name ?? '' : '';
  const where = [zone, t ? tagDetails(t) : ''].filter(Boolean).join(' · ');
  const live = !!t?.live;
  const reason = e.meta?.reason as string | undefined;
  switch (e.to) {
    case 'reported':
      return { ...base, what: 'reported a tag', where, tagId: e.subjectId, live, isReport: true };
    case 'open':
      if (e.from === 'reported') {
        if (person?.role === 'admin') return { ...base, what: 'approved a report', where, tagId: e.subjectId, live };
        return { ...base, who: `${who}’s report`, what: 'went on the map', where, tagId: e.subjectId, live };
      }
      if (e.meta?.claimExpired) return { ...base, what: 'reopened a tag: the claim ran out', where, tagId: e.subjectId, live };
      return { ...base, what: 'handed a tag back to the queue', where, tagId: e.subjectId, live };
    case 'overdue':
      return { ...base, what: 'marked a tag overdue', where, tagId: e.subjectId, live, overdue: true };
    case 'assigned':
      return { ...base, what: person?.role === 'volunteer' ? 'claimed a tag' : person?.role === 'admin' ? 'dispatched a tag' : 'accepted a tag', where, tagId: e.subjectId, live };
    case 'on_site':
      return { ...base, what: base.checkLocation ? `arrived on site, though their phone said ${e.meta?.distanceM} m away` : 'arrived on site', where, tagId: e.subjectId, live };
    case 'cleaned': {
      const took = t ? ` in ${duration(minutes(t.createdAt, e.at))}` : '';
      const photo = e.meta?.afterPhoto ? ', with an after photo' : '';
      const far = base.checkLocation && e.meta?.afterPhoto ? `, though their phone said ${e.meta?.distanceM} m away` : '';
      return { ...base, what: `cleaned a tag${took}${photo}${far}`, where, tagId: e.subjectId, live };
    }
    case 'not_cleanable': {
      const why = t?.closedReason ? `: ${CLOSED_REASON_WORDS[t.closedReason].toLowerCase()}` : '';
      return { ...base, what: `closed a tag as not cleanable${why}`, where, tagId: e.subjectId, live };
    }
    case 'rejected': {
      const why = reason && reason in REJECT_REASON_WORDS ? ` as ${REJECT_REASON_WORDS[reason as keyof typeof REJECT_REASON_WORDS].toLowerCase()}` : '';
      return { ...base, what: `rejected a report${why}`, where, tagId: e.subjectId, live };
    }
    default:
      return { ...base, what: `moved a tag to ${String(e.to)}`, where, tagId: e.subjectId, live };
  }
}
