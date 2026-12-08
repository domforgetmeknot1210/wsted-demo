import type { Tag, Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';

const minutesBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 60_000;

/** Open past the zone's threshold. */
export function isOverdue(tag: Tag, zone: Pick<Zone, 'overdueMinutes'> | undefined, now: string): boolean {
  if (tag.status !== 'open') return false;
  return minutesBetween(tag.createdAt, now) > (zone?.overdueMinutes ?? RULES.overdueMinutes);
}

/** Overdue and unassigned, and the last alert is at least the re-alert interval old. */
export function needsRealert(tag: Tag, lastAlertAt: string | undefined, now: string, cfg = RULES): boolean {
  if (tag.status !== 'overdue') return false;
  if (!lastAlertAt) return true;
  return minutesBetween(lastAlertAt, now) >= cfg.overdueRealertMinutes;
}

export function claimExpired(tag: Tag, now: string): boolean {
  return tag.status === 'assigned' && !!tag.claimedUntil && Date.parse(now) >= Date.parse(tag.claimedUntil);
}

/** Public map: active tags, plus cleaned ones for 24 h. Never reported (in moderation) or rejected. */
export function visibleOnPublicMap(tag: Tag, now: string, cfg = RULES): boolean {
  if (['open', 'overdue', 'assigned', 'on_site'].includes(tag.status)) return true;
  if (tag.status === 'cleaned' && tag.cleanedAt) return minutesBetween(tag.cleanedAt, now) <= cfg.cleanedFadeMinutes;
  return false;
}

export function minutesToClean(tag: Tag): number | null {
  return tag.cleanedAt ? minutesBetween(tag.createdAt, tag.cleanedAt) : null;
}

/**
 * Whether a zone reads as missing its SLA on the admin heat map page: its median time to clean is past
 * the zone's overdue threshold, or it has tags overdue right now. There is no separate SLA target yet.
 */
export function zoneMissedSla(m: { medianMinutesToClean: number | null; overdueNow: number }, zone: Pick<Zone, 'overdueMinutes'>): boolean {
  return (m.medianMinutesToClean !== null && m.medianMinutesToClean > zone.overdueMinutes) || m.overdueNow > 0;
}
