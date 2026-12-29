// Rounds: a crew member's time at one building, from Start to Finish (pure).
import type { Round } from '@/lib/data/types';
import { RULES } from './config';

const minutesBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000;

/** Open for so long that Finish was surely forgotten. */
export const roundIsStale = (r: Pick<Round, 'startedAt'>, now: string) => minutesBetween(r.startedAt, now) > RULES.roundMaxMinutes;

/** Minutes from Start to Finish. Null while it is open, and when Finish was forgotten: a wrong time is worse than none. */
export function roundMinutes(r: Round): number | null {
  if (!r.finishedAt || roundIsStale(r, r.finishedAt)) return null;
  return Math.max(0, minutesBetween(r.startedAt, r.finishedAt));
}

/**
 * Visits and time on site. Two people there at once are one visit, and their time is not added up twice. A round whose
 * Finish was forgotten is a visit with no time.
 */
export function visitsFrom(rounds: Round[]): { visits: number; minutes: number; untimed: number } {
  const done = rounds.filter((r) => r.finishedAt).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const visits: { from: number; to: number; timed: boolean }[] = [];
  for (const r of done) {
    const minutes = roundMinutes(r);
    const from = Date.parse(r.startedAt);
    const to = from + (minutes ?? 0) * 60_000;
    const last = visits.at(-1);
    if (last && from <= last.to) { last.to = Math.max(last.to, to); last.timed ||= minutes !== null; } else visits.push({ from, to, timed: minutes !== null });
  }
  return { visits: visits.length, minutes: visits.reduce((s, v) => s + (v.to - v.from) / 60_000, 0), untimed: visits.filter((v) => !v.timed).length };
}
