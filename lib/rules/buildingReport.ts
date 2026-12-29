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
// - visits       = finished rounds that started in the period (rounds.ts). Rounds are the one thing not read from events.
// - weeks        = spots logged in each week, Monday to Sunday, cut to the period.
// - cleanedBeforeCheck = cleaned before the next hour the city starts checking homes (RULES.cityCheckHours).
import type { Building, Point, Round, StatusEvent, Tag, TagCleaning, TagSize, TagStatus } from '@/lib/data/types';
import { RULES } from './config';
import { median, tagHistories } from './metrics';
import { visitsFrom } from './rounds';
import { clusterSpots } from './sitePlan';
import { isTest } from './spots';
import { CLOSED_TAG_STATUSES } from './stateMachine';

export interface BuildingReportRow {
  tagId: string;
  point: Point;
  spotNumber?: number;
  loggedAt: string;
  /** Only when it was cleaned by the end of the period. */
  cleanedAt?: string;
  state: 'cleaned' | 'street' | 'not_cleanable';
  minutesToClean: number | null;
  /** An after photo was taken, whether or not it has been deleted since. */
  afterPhoto: boolean;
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
  /** Finished rounds, and the minutes there. `untimed`: visits whose Finish was forgotten. */
  visits: { visits: number; minutes: number; untimed: number };
  weeks: { from: string; to: string; logged: number }[];
  /** Trouble spots, largest first: which rows are in each. */
  clusters: number[][];
  cleanedBeforeCheck: number;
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

/** The weeks a period touches, each cut to the period. */
function weeksIn({ from, to }: { from: string; to: string }): { from: string; to: string }[] {
  const weeks = [];
  for (let monday = addDays(from, -weekday(from)); monday <= to; monday = addDays(monday, 7)) {
    const sunday = addDays(monday, 6);
    weeks.push({ from: monday < from ? from : monday, to: sunday > to ? to : sunday });
  }
  return weeks;
}

const localHour = new Intl.DateTimeFormat('en-US', { timeZone: RULES.timeZone, hour: 'numeric', hourCycle: 'h23' });
/** How many times the city had started checking by then, counted from some day long ago. */
const checksBy = (iso: string) => Date.parse(`${dayOf(iso)}T00:00:00Z`) / 86_400_000 * RULES.cityCheckHours.length
  + RULES.cityCheckHours.filter((h) => Number(localHour.format(new Date(iso))) >= h).length;
/** No checking hour started between the two. */
export const beforeNextCheck = (loggedAt: string, cleanedAt: string) => checksBy(loggedAt) === checksBy(cleanedAt);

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

export function computeBuildingReport({ building, period, tags, events, rounds = [] }: { building: Building; period: string; tags: Tag[]; events: StatusEvent[]; rounds?: Round[] }): BuildingReport {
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
      tagId: h.id, point: t.point, spotNumber: t.spotNumber, loggedAt: h.reportedAt, size: t.size, cleaning: t.cleaning,
      state: cleaned ? 'cleaned' : closed ? 'not_cleanable' : 'street',
      ...(cleaned ? { cleanedAt: last.at } : {}),
      minutesToClean: cleaned ? (Date.parse(last.at) - Date.parse(h.reportedAt)) / 60_000 : null,
      afterPhoto: cleaned && last.meta?.afterPhoto === true,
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
    visits: visitsFrom(rounds.filter((r) => r.buildingId === building.id && !r.test && dayOf(r.startedAt) >= from && dayOf(r.startedAt) <= to)),
    weeks: weeksIn({ from, to }).map((w) => ({ ...w, logged: rows.filter((r) => dayOf(r.loggedAt) >= w.from && dayOf(r.loggedAt) <= w.to).length })),
    clusters: clusterSpots(rows.map((r) => r.point)),
    cleanedBeforeCheck: done.filter((r) => beforeNextCheck(r.loggedAt, r.cleanedAt!)).length,
    medianMinutesToClean: median(done.map((r) => r.minutesToClean!)),
  };
}
