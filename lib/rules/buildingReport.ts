// The report for one building over a month or a week (pure). Every date and count comes from tag events, as in metrics.ts; the tag
// record only says which building, which number, the ratings, and whether the spot counts.
//
// - period       = a New York calendar month, 'YYYY-MM', or the week that starts on a Monday, 'YYYY-MM-DD'.
// - a spot is in = logged by the end of the period and not closed before it began, so one carried over shows up too.
// - logged       = its 'reported' event is in the period.
// - alreadyThere = logged before the period and still on the street when it began.
// - cleaned      = its 'cleaned' event is in the period.
// - stillThere   = not closed by the end of the period (or by now, for the one under way).
// - left out     = tests, samples, rejected reports.
import type { Building, StatusEvent, Tag, TagCleaning, TagSize, TagStatus } from '@/lib/data/types';
import { RULES } from './config';
import { median, tagHistories } from './metrics';
import { isTest } from './spots';
import { CLOSED_TAG_STATUSES } from './stateMachine';

export interface BuildingReportRow {
  tagId: string;
  spotNumber?: number;
  loggedAt: string;
  /** Only when it was cleaned by the end of the period. */
  cleanedAt?: string;
  state: 'cleaned' | 'street' | 'not_cleanable';
  minutesToClean: number | null;
  /** An after photo was taken, whether or not it has been deleted since. */
  afterPhoto: boolean;
  /** Logged by the crew. A resident's photo is only for checking their log, so it never goes in a report. */
  byCrew: boolean;
  /** Cleaned by the crew, so its after photo is kept as long as their other photos. */
  cleanedByCrew: boolean;
  size?: TagSize;
  cleaning?: TagCleaning;
}

export interface BuildingReport {
  building: Building;
  period: string;
  logged: number;
  alreadyThere: number;
  cleaned: number;
  stillThere: number;
  notCleanable: number;
  /** Of the spots cleaned, how many have an after photo. */
  withAfterPhoto: number;
  /** New York days with at least one cleanup, 'YYYY-MM-DD', oldest first. */
  cleanupDays: string[];
  medianMinutesToClean: number | null;
  rows: BuildingReportRow[];
}

const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: RULES.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayOf = (iso: string) => localDay.format(new Date(iso));
export const monthOf = (iso: string) => dayOf(iso).slice(0, 7);
export const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.slice(0, 10) === v;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** 0 for Monday to 6 for Sunday. */
const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

/** The first and last New York day of a month or a week, or null when it is neither. */
export function periodDays(period: unknown): { from: string; to: string } | null {
  if (isMonth(period)) {
    const [y, m] = period.split('-').map(Number);
    return { from: `${period}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
  }
  return isDay(period) && weekday(period) === 0 ? { from: period, to: addDays(period, 6) } : null;
}

/** This week and the ones before it, each as its Monday, newest first. */
export function recentWeeks(now: string, count = 12): string[] {
  const today = dayOf(now);
  const monday = addDays(today, -weekday(today));
  return Array.from({ length: count }, (_, i) => addDays(monday, -7 * i));
}

/** This month and the ones before it, newest first. */
export function recentMonths(now: string, count = 12): string[] {
  const [y, m] = monthOf(now).split('-').map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
}

/** Which of a spot's photos may be shown in a report and are still kept. The rest of the row reads the same without them. */
export function photosKept(r: Pick<BuildingReportRow, 'loggedAt' | 'cleanedAt' | 'afterPhoto' | 'byCrew' | 'cleanedByCrew'>, now: string): { before: boolean; after: boolean } {
  const within = (at: string, minutes: number) => Date.parse(now) - Date.parse(at) < minutes * 60_000;
  return {
    before: r.byCrew && within(r.loggedAt, RULES.crewPhotoKeepMinutes),
    after: r.afterPhoto && !!r.cleanedAt && within(r.cleanedAt, r.cleanedByCrew ? RULES.crewPhotoKeepMinutes : RULES.photoKeepMinutes),
  };
}

export function computeBuildingReport({ building, period, tags, events }: { building: Building; period: string; tags: Tag[]; events: StatusEvent[] }): BuildingReport {
  const { from, to } = periodDays(period)!;
  const mine = tags.filter((t) => t.buildingId === building.id && !isTest(t));
  const byId = new Map(mine.map((t) => [t.id, t]));
  const rows: BuildingReportRow[] = [];
  for (const h of tagHistories(mine, events)) {
    if (!h.reportedAt || h.current === 'rejected' || dayOf(h.reportedAt) > to) continue;
    const last = h.events.filter((e) => dayOf(e.at) <= to).at(-1)!;
    const state = last.to as TagStatus;
    const closed = CLOSED_TAG_STATUSES.includes(state);
    if (closed && dayOf(last.at) < from) continue;
    const t = byId.get(h.id)!;
    const cleaned = state === 'cleaned';
    rows.push({
      tagId: h.id, spotNumber: t.spotNumber, loggedAt: h.reportedAt, size: t.size, cleaning: t.cleaning,
      state: cleaned ? 'cleaned' : closed ? 'not_cleanable' : 'street',
      ...(cleaned ? { cleanedAt: last.at } : {}),
      minutesToClean: cleaned ? (Date.parse(last.at) - Date.parse(h.reportedAt)) / 60_000 : null,
      byCrew: h.events.some((e) => e.to === 'reported' && e.meta?.crew === true),
      afterPhoto: cleaned && last.meta?.afterPhoto === true,
      cleanedByCrew: cleaned && last.meta?.crew === true,
    });
  }
  rows.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt) || (a.spotNumber ?? 0) - (b.spotNumber ?? 0) || a.tagId.localeCompare(b.tagId));
  const done = rows.filter((r) => r.state === 'cleaned');
  return {
    building, period, rows,
    logged: rows.filter((r) => dayOf(r.loggedAt) >= from).length,
    alreadyThere: rows.filter((r) => dayOf(r.loggedAt) < from).length,
    cleaned: done.length,
    stillThere: rows.filter((r) => r.state === 'street').length,
    notCleanable: rows.filter((r) => r.state === 'not_cleanable').length,
    withAfterPhoto: done.filter((r) => r.afterPhoto).length,
    cleanupDays: [...new Set(done.map((r) => dayOf(r.cleanedAt!)))].sort(),
    medianMinutesToClean: median(done.map((r) => r.minutesToClean!)),
  };
}
