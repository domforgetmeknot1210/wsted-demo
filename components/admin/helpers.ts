// Pure helpers for the admin screens: periods, heat colour scale, box select, auto-assign choice, formatting.
import type { Bounds, DropoffLog, Period, Profile, Tag } from '@/lib/data/types';
import { TOKENS } from '@/lib/ui/tokens';

export type PeriodKey = 'day' | 'week' | 'two_weeks';
export const PERIODS: { key: PeriodKey; label: string; days: number }[] = [
  { key: 'day', label: 'Day', days: 1 },
  { key: 'week', label: 'Week', days: 7 },
  { key: 'two_weeks', label: '2 weeks', days: 14 },
];

const DAY_MS = 864e5;

export function periodFor(key: PeriodKey, now: string): Period {
  const days = PERIODS.find((p) => p.key === key)?.days ?? 7;
  return { from: new Date(Date.parse(now) - days * DAY_MS).toISOString(), to: now };
}

/** Whole days covered by a period, at least one. */
export function periodDays(p: Period): number {
  return Math.max(1, Math.round((Date.parse(p.to) - Date.parse(p.from)) / DAY_MS));
}

export function csvFilename(key: PeriodKey, now: string): string {
  return `wsted-export-${key.replace('_', '-')}-${now.slice(0, 10)}.csv`;
}

/** A custom export range from two YYYY-MM-DD dates (the viewer's local days, both included), or an error word for the screen. */
export function periodFromDates(from: string, to: string, now: string): { period: Period } | { error: 'missing' | 'order' | 'future' } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return { error: 'missing' };
  const local = (d: string, h: number, m: number, s: number, ms: number) => { const [y, mo, day] = d.split('-').map(Number); return new Date(y, mo - 1, day, h, m, s, ms).getTime(); };
  const start = local(from, 0, 0, 0, 0);
  const end = local(to, 23, 59, 59, 999);
  if (Number.isNaN(start) || Number.isNaN(end)) return { error: 'missing' };
  if (end < start) return { error: 'order' };
  if (start > Date.parse(now)) return { error: 'future' };
  return { period: { from: new Date(start).toISOString(), to: new Date(Math.min(end, Date.parse(now))).toISOString() } };
}

export const csvFilenameRange = (from: string, to: string) => `wsted-export-${from}-to-${to}.csv`;

// ---------- errors ----------

/** A sentence for a DataError code, never the raw message. Unknown codes get the fallback. */
export function errorText(e: unknown, byCode: Record<string, string>, fallback: string): string {
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : '';
  return byCode[code] ?? fallback;
}

export const COMMON_ERRORS: Record<string, string> = {
  forbidden: 'This account is not allowed to do that. Sign in as an admin.',
  not_found: 'That item no longer exists. It may have been removed.',
  bad_transition: 'Its status changed in the meantime. Refresh and try again.',
  bad_photo: 'That photo could not be used.',
};

// ---------- drop-off history ----------

export function dropoffSummary(logs: Pick<DropoffLog, 'kind' | 'bags'>[]) {
  return {
    bags: logs.filter((l) => l.kind === 'drop').reduce((s, l) => s + l.bags, 0),
    drops: logs.filter((l) => l.kind === 'drop').length,
    fullReports: logs.filter((l) => l.kind === 'full_report').length,
    services: logs.filter((l) => l.kind === 'serviced').length,
  };
}

// ---------- heat scale ----------

/** Heat is an ink ramp: yellow and orange are reserved for actions and overdue. */
export const HEAT_COLOR = TOKENS.ink;
export const HEAT_MIN_OPACITY = 0.12;
export const HEAT_MAX_OPACITY = 0.8;

export function heatRange(values: number[]): { min: number; max: number } {
  if (!values.length) return { min: 0, max: 0 };
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** 0 to 1 position of a value in the range; a flat range reads as full. */
export function heatRatio(value: number, min: number, max: number): number {
  if (max <= min) return 1;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

/** Opacity of the ink fill for a value: sequential, never reaching zero. */
export function heatOpacity(value: number, min: number, max: number): number {
  return HEAT_MIN_OPACITY + (HEAT_MAX_OPACITY - HEAT_MIN_OPACITY) * heatRatio(value, min, max);
}

// ---------- box select ----------

export interface Rect { x: number; y: number; w: number; h: number }
export interface PxPoint { x: number; y: number }
export interface LngLat { lng: number; lat: number }

export function normalizeRect(a: PxPoint, b: PxPoint): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

/** A drag shorter than this many pixels counts as a click, not a box. */
export const MIN_BOX_PX = 6;
export const isBox = (r: Rect) => r.w >= MIN_BOX_PX || r.h >= MIN_BOX_PX;

export function boundsFromCorners(a: LngLat, b: LngLat): Bounds {
  return { north: Math.max(a.lat, b.lat), south: Math.min(a.lat, b.lat), east: Math.max(a.lng, b.lng), west: Math.min(a.lng, b.lng) };
}

export function tagsInBounds<T extends { id: string; point: { lat: number; lng: number } }>(tags: T[], b: Bounds): string[] {
  return tags.filter((t) => t.point.lat <= b.north && t.point.lat >= b.south && t.point.lng <= b.east && t.point.lng >= b.west).map((t) => t.id);
}

// ---------- dispatch ----------

/** Tags an admin can dispatch: waiting for a crew. */
export const isDispatchable = (t: Pick<Tag, 'status'>) => t.status === 'open' || t.status === 'overdue';

export function jobLoad(tags: Tag[]): Map<string, number> {
  const load = new Map<string, number>();
  for (const t of tags) {
    if (t.assigneeId && (t.status === 'assigned' || t.status === 'on_site')) load.set(t.assigneeId, (load.get(t.assigneeId) ?? 0) + 1);
  }
  return load;
}

/** On-shift contractor in the tag's zone with the fewest jobs; ties by id so the choice is stable. */
export function pickContractor(tag: Pick<Tag, 'zoneId'>, contractors: Profile[], load: Map<string, number>): Profile | undefined {
  return contractors
    .filter((c) => c.role === 'contractor' && c.onShift && c.zoneId === tag.zoneId)
    .sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.id.localeCompare(b.id))[0];
}

// ---------- formatting ----------

export function fmtMin(m: number | null): string {
  if (m === null) return '–';
  const total = Math.round(m); // round first, so 119.6 is "2 h 00 m", never "1 h 60 m"
  return total < 60 ? `${total} m` : `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')} m`;
}
export const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);
export const ageMinutes = (iso: string, now: string) => Math.max(0, Math.round((Date.parse(now) - Date.parse(iso)) / 60_000));
