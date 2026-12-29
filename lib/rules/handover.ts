// 1.7: handing a building to another cleaning company (pure). A handover holds who at the building agreed to share, a
// private link that opens one job sheet, and how far the deal has got.
//
// - permission = a name at the building, the day they agreed, and the company they agreed to. No link without all three.
// - job sheet  = the building's real spots logged in the last `jobSheetWeeks` New York weeks, from events, as in buildingReport.ts.
// - perWeek    = spots logged in a finished week, on average. Empty until one week has finished: a part week would mislead.
// - photos     = the crew's only, and only while they are kept. A resident's photo is for checking their log.
// - where      = what the admin typed, or else the building's address.
// - minutes    = what the admin typed, or else the average of the visits with a time (rounds.ts).
// - never on a job sheet: the fee, who agreed, the building's contact and its own notes (they may hold a door code), who logged a spot, or anything about another building.
import type { Building, Handover, HandoverInput, HandoverStatus, JobSheet, JobSheetSpot, Round, StatusEvent, Tag } from '@/lib/data/types';
import { computeBuildingReport, dayOf, isDay, recentWeeks } from './buildingReport';
import { RULES } from './config';

export const HANDOVER_STATUSES: HandoverStatus[] = ['draft', 'sent', 'quoted', 'signed', 'paid'];

/** One line, trimmed. Empty when nothing is left; null when it isn't text or is too long. */
const line = (v: unknown, max: number): string | null => {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  return s.length <= max ? s : null;
};
const wholeUpTo = (v: unknown, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max;

type Details = Omit<HandoverInput, 'id' | 'buildingId'>;

/** Checks what a phone sent. Null when any part can't be used, so nothing is dropped without a word. */
export function cleanHandover(input: Partial<HandoverInput> | undefined, now: string): Details | null {
  const company = line(input?.company, RULES.buildingNameMaxLength);
  const agreedBy = line(input?.agreedBy, RULES.buildingNameMaxLength);
  const where = line(input?.where, RULES.handoverNoteMaxLength);
  const access = line(input?.access, RULES.handoverNoteMaxLength);
  if (!company || agreedBy === null || where === null || access === null) return null;
  const { agreedOn, minutesPerVisit, feeDollars } = input!;
  if (agreedOn && (!isDay(agreedOn) || agreedOn > dayOf(now))) return null;
  if (minutesPerVisit != null && !wholeUpTo(minutesPerVisit, RULES.maxVisitMinutes)) return null;
  if (feeDollars != null && !wholeUpTo(feeDollars, RULES.maxHandoverFee)) return null;
  return {
    company,
    ...(agreedBy ? { agreedBy } : {}), ...(agreedOn ? { agreedOn } : {}),
    ...(where ? { where } : {}), ...(access ? { access } : {}),
    ...(minutesPerVisit != null ? { minutesPerVisit } : {}), ...(feeDollars != null ? { feeDollars } : {}),
  };
}

export const hasPermission = (h: Pick<Handover, 'company' | 'agreedBy' | 'agreedOn'>) => !!(h.company && h.agreedBy && h.agreedOn);

/** The building agreed to one company, on one day. Change any of it and an old link no longer has permission behind it. */
export const samePermission = (a: Details, b: Details) => a.company === b.company && a.agreedBy === b.agreedBy && a.agreedOn === b.agreedOn;

export const linkOpen = (h: Handover, now: string) => !!h.link && hasPermission(h) && now < h.link.expiresAt;

/** 43 letters nobody can guess. It is shown once; only its hash is kept. */
export function newLinkToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const isLinkToken = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v);

export async function hashLinkToken(token: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`wsted-job:${token}`)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The sheet without its photos; the store adds those for the spots in `withPhotos`, newest first. */
export function computeJobSheet({ handover, building, tags, events, rounds = [], now }: {
  handover: Handover; building: Building; tags: Tag[]; events: StatusEvent[]; rounds?: Round[]; now: string;
}): { sheet: JobSheet; withPhotos: { tagId: string; at: number; before: boolean; after: boolean }[] } {
  const byId = new Map(tags.map((t) => [t.id, t]));
  const weeks = recentWeeks(now, RULES.jobSheetWeeks).reverse();
  const reports = weeks.map((period) => computeBuildingReport({ building, period, tags, events, rounds }));
  // The last report knows how each spot stands now; the earlier ones only what was logged and cleaned in their week.
  const rows = new Map(reports.flatMap((r) => r.rows).map((r) => [r.tagId, r]));
  const listed = [...rows.values()].filter((r) => dayOf(r.loggedAt) >= weeks[0]).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt) || a.tagId.localeCompare(b.tagId));
  const first = reports.findIndex((r) => r.logged > 0);
  const byWeek = first < 0 ? [] : reports.slice(first).map((r) => ({ monday: r.period, logged: r.logged, cleaned: r.cleaned }));
  const finished = byWeek.slice(0, -1); // the last one is still under way
  const spots: JobSheetSpot[] = listed.map((r) => ({
    point: { lat: byId.get(r.tagId)!.point.lat, lng: byId.get(r.tagId)!.point.lng },
    ...(r.spotNumber ? { spotNumber: r.spotNumber } : {}), ...(r.size ? { size: r.size } : {}), ...(r.cleaning ? { cleaning: r.cleaning } : {}),
    loggedAt: r.loggedAt, ...(r.cleanedAt ? { cleanedAt: r.cleanedAt } : {}), state: r.state,
  }));
  const byCrew = (id: string, to: 'reported' | 'cleaned') => events.some((e) => e.subjectId === id && e.to === to && e.meta?.crew === true);
  const kept = (at: string) => Date.parse(now) - Date.parse(at) < RULES.crewPhotoKeepMinutes * 60_000;
  const withPhotos = listed.map((r, at) => {
    return { tagId: r.tagId, at, before: byCrew(r.tagId, 'reported') && kept(r.loggedAt), after: r.afterPhoto && byCrew(r.tagId, 'cleaned') && kept(r.cleanedAt!) };
  }).filter((r) => r.before || r.after).slice(0, RULES.jobSheetPhotoSpots);
  const { company, access } = handover;
  const where = handover.where ?? building.address;
  const visits = reports.reduce((s, r) => s + r.visits.visits, 0);
  const timedVisits = visits - reports.reduce((s, r) => s + r.visits.untimed, 0);
  const average = timedVisits ? Math.max(1, Math.round(reports.reduce((s, r) => s + r.visits.minutes, 0) / timedVisits)) : undefined;
  const minutesPerVisit = handover.minutesPerVisit ?? average;
  return {
    withPhotos,
    sheet: {
      building: building.name, company, ...(where ? { where } : {}), ...(access ? { access } : {}), ...(minutesPerVisit ? { minutesPerVisit } : {}),
      ...(!handover.minutesPerVisit && average ? { timed: true as const } : {}), visits,
      ...(handover.link ? { expiresAt: handover.link.expiresAt } : {}),
      from: weeks[0], to: dayOf(now), byWeek,
      perWeek: finished.length ? Math.round((finished.reduce((s, w) => s + w.logged, 0) / finished.length) * 10) / 10 : null,
      cleaningDays: new Set(reports.flatMap((r) => r.cleanupDays)).size,
      spots,
    },
  };
}
