// Pure helpers for the resident screens (R1–R8). No React, no storage: easy to test in node.
import type { AppNotification, Dropoff, DropoffStatus, Point, PublicTag, Tag, TagSize, TagStatus, TagSurface } from '@/lib/data/types';
import type { MyReport } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';
import { WILLIAMSBURG_VIEW } from '@/lib/geo/williamsburg';
import { RULES } from '@/lib/rules/config';
import { distanceM } from '@/lib/rules/geo';

// ---------- demo mode ----------

export function isDemoEnabled(demoFlag: string | undefined, nodeEnv: string | undefined): boolean {
  return demoFlag === 'true' || nodeEnv === 'development';
}
// Literal env reads so the bundler can inline them in the browser build.
export const DEMO_ENABLED = isDemoEnabled(process.env.NEXT_PUBLIC_DEMO_MODE, process.env.NODE_ENV);

/** A point inside Williamsburg, for demos run from somewhere else. */
export const DEMO_POINT: Point = { lat: WILLIAMSBURG_VIEW.center[1], lng: WILLIAMSBURG_VIEW.center[0], accuracyM: 5 };

/** A point a few metres north of `p`, well inside the on-site radius. */
export function nearPoint(p: Point): Point {
  const metres = RULES.onSiteRadiusM / 5;
  return { lat: p.lat + metres / 111_320, lng: p.lng, accuracyM: 5 };
}

// ---------- time ----------

const minutesBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000;

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 1) return 'under a minute';
  if (m < 60) return `${m} min`;
  if (m < 24 * 60) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  const d = Math.floor(m / (24 * 60));
  return `${d} ${d === 1 ? 'day' : 'days'}`;
}

export function formatAgo(iso: string, now: string): string {
  const m = minutesBetween(iso, now);
  if (m < 1) return 'just now';
  return `${formatDuration(m)} ago`;
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

/** The last seven days, ending now (R7). */
export function weekPeriod(now: string) {
  return { from: new Date(Date.parse(now) - 7 * 864e5).toISOString(), to: now };
}

// ---------- errors ----------

export function isDataError(e: unknown): e is DataError {
  return e instanceof DataError || (typeof e === 'object' && e !== null && (e as { name?: string }).name === 'WstedDataError');
}

/** A plain message for every DataError code. Unknown failures get a generic one. */
export function errorMessage(e: unknown): string {
  if (!isDataError(e)) return 'Something went wrong on our side. Try again in a moment.';
  switch (e.code) {
    case 'rate_limited':
      return `That's ${RULES.reportRateLimitPerHour} reports in the last hour. Give it a little while and try again.`;
    case 'outside_area':
      return 'That spot is outside the Williamsburg demo area. Move the pin, or head into the neighborhood.';
    case 'too_far': {
      const d = typeof e.detail?.distanceM === 'number' ? e.detail.distanceM : undefined;
      return `${d === undefined ? 'You are too far away' : `You are ${d} m away`}. Drops count within ${RULES.onSiteRadiusM} m. Move closer and try again.`;
    }
    case 'bad_transition':
      return 'That has just changed, so it can’t be done right now. Refresh and have another look.';
    case 'already_claimed':
      return 'A neighbor got there first.';
    case 'not_found':
      return 'We can’t find that any more. It may have been removed.';
    case 'forbidden':
      return 'This account can’t do that. For volunteering, accept the code of conduct first.';
    case 'not_implemented':
      return 'That isn’t available in this build yet.';
    default:
      return 'Something went wrong. Try again.';
  }
}

/** Runs fn; on a non-DataError failure (a weak connection) tries again, then gives up. DataErrors are answers, never retried. */
export async function withRetry<T>(
  fn: () => Promise<T>,
  opts: { retries?: number; delayMs?: number; onRetry?: () => void; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const { retries = 1, delayMs = 800, onRetry, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = opts;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (isDataError(e) || attempt >= retries) throw e;
      onRetry?.();
      await sleep(delayMs);
    }
  }
}

// ---------- R2: chips ----------

export const SIZE_CHIPS: { value: TagSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'large', label: 'Large' },
];
export const SURFACE_CHIPS: { value: TagSurface; label: string }[] = [
  { value: 'sidewalk', label: 'Sidewalk' },
  { value: 'tree_pit', label: 'Tree pit' },
  { value: 'grass', label: 'Grass' },
  { value: 'curb', label: 'Curb' },
];
export const surfaceLabel = (s?: TagSurface) => SURFACE_CHIPS.find((c) => c.value === s)?.label;
export const sizeLabel = (s?: TagSize) => SIZE_CHIPS.find((c) => c.value === s)?.label;

// ---------- R3: duplicates ----------

export function nearestDuplicate(point: Point, dups: PublicTag[]): { tag: PublicTag; distanceM: number } | null {
  let best: { tag: PublicTag; distanceM: number } | null = null;
  for (const tag of dups) {
    const d = distanceM(point, tag.point);
    if (!best || d < best.distanceM) best = { tag, distanceM: d };
  }
  return best;
}

export function duplicateSummary(point: Point, dups: PublicTag[], now: string): string {
  const near = nearestDuplicate(point, dups);
  if (!near) return '';
  const more = dups.length > 1 ? ` (${dups.length} are nearby in all.)` : '';
  return `A neighbor tagged a spot ${Math.round(near.distanceM)} m away, ${formatAgo(near.tag.createdAt, now)}. Is it the same one?${more}`;
}

/** True when there is a nearby tag the resident has not yet ruled out with "It's a different one". */
export function unresolvedDuplicates(dups: PublicTag[], dismissed: ReadonlySet<string>): PublicTag[] {
  return dups.filter((d) => !dismissed.has(d.id));
}

// ---------- R5: my reports ----------

export function statusWord(status: TagStatus): string {
  switch (status) {
    case 'reported': return 'In review';
    case 'open':
    case 'overdue': return 'Open';
    case 'assigned': return 'Assigned';
    case 'on_site': return 'Crew on site';
    case 'cleaned': return 'Cleaned';
    case 'not_cleanable': return 'Not cleanable';
    case 'rejected': return 'Not accepted';
  }
}

export function closedReasonText(reason?: Tag['closedReason']): string | undefined {
  switch (reason) {
    case 'not_found': return 'The crew could not find it.';
    case 'inaccessible': return 'The crew could not reach it.';
    case 'hazardous': return 'Flagged as hazardous, so it is left to specialists.';
    default: return undefined;
  }
}

export interface CleanedBanner { id: string; tagId?: string; minutes: number | null }

/** Unread "cleaned" notifications, with the time it took when the report is known. */
export function cleanedBanners(notifications: AppNotification[], reports: MyReport[]): CleanedBanner[] {
  return notifications
    .filter((n) => n.type === 'tag_cleaned' && !n.readAt)
    .map((n) => ({ id: n.id, tagId: n.tagId, minutes: reports.find((r) => r.tag.id === n.tagId)?.minutesToClean ?? null }));
}

export function bannerText(b: CleanedBanner): string {
  return b.minutes === null ? 'One of your spots was cleaned.' : `One of your spots was cleaned. It took ${formatDuration(b.minutes)}.`;
}

// ---------- R6: drop-offs ----------

export const DROPOFF_STATUS_LABEL: Record<DropoffStatus, string> = {
  available: 'Available',
  full: 'Full',
  out_of_service: 'Out of service',
};

export interface DropoffWithDistance { dropoff: Dropoff; distanceM?: number }

export function sortDropoffs(dropoffs: Dropoff[], from?: Point | null): DropoffWithDistance[] {
  const rows = dropoffs.map((dropoff) => ({ dropoff, distanceM: from ? distanceM(from, dropoff.point) : undefined }));
  return rows.sort((a, b) => (a.distanceM !== undefined && b.distanceM !== undefined ? a.distanceM - b.distanceM : a.dropoff.name.localeCompare(b.dropoff.name)));
}

export const withinDropRange = (d?: number) => d !== undefined && d <= RULES.onSiteRadiusM;

export function hereLine(d?: number): string {
  if (d === undefined) return 'Location needed to check the distance';
  return withinDropRange(d) ? `You’re here · within ${RULES.onSiteRadiusM} m` : `${formatDistance(d)} away · get within ${RULES.onSiteRadiusM} m to log a drop`;
}

// ---------- R8: volunteering ----------

export const CODE_OF_CONDUCT: string[] = [
  'Wear gloves and bring your own bags.',
  'Skip anything hazardous: needles, broken glass, anything that looks medical or chemical. Report it instead.',
  'Stay off private property. Public sidewalks, curbs and tree pits only.',
];

// ---------- map overlay math ----------

/** Pixel position of a point in a MapLibre view with the given centre and zoom (512 px tiles). */
export function projectToViewport(p: Pick<Point, 'lat' | 'lng'>, center: [number, number], zoom: number, width: number, height: number) {
  const scale = 512 * 2 ** zoom;
  const x = (lng: number) => (lng + 180) / 360;
  const y = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
  return { x: (x(p.lng) - x(center[0])) * scale + width / 2, y: (y(p.lat) - y(center[1])) * scale + height / 2 };
}
