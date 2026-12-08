// Pure helpers for the operator screens. No React, no storage: unit-tested in tests/operator/.
import { DataError } from '@/lib/data/errors';
import type { AppNotification, DropoffStatus, NotificationType, Point, Profile, Tag, TagStatus } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { distanceM, withinOnSiteRadius } from '@/lib/rules/geo';

/** "6 h 20 m", "45 m", "just now". Minutes in, text out. */
export function formatAge(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h} h` : `${h} h ${String(r).padStart(2, '0')} m`;
}

export function formatDistance(metres: number | undefined): string | null {
  if (metres === undefined || !Number.isFinite(metres)) return null;
  if (metres < 1000) return `${Math.round(metres)} m`;
  return `${(metres / 1000).toFixed(1)} km`;
}

export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Milliseconds left on a volunteer claim, or null when the tag carries no claim. */
export function claimRemainingMs(tag: Pick<Tag, 'claimedUntil'>, nowMs: number): number | null {
  if (!tag.claimedUntil) return null;
  return Date.parse(tag.claimedUntil) - nowMs;
}

const TAG_WORDS: Record<TagStatus, string> = {
  reported: 'In review',
  open: 'Open',
  overdue: 'Overdue',
  assigned: 'Assigned',
  on_site: 'On site',
  cleaned: 'Cleaned',
  not_cleanable: 'Not cleanable',
  rejected: 'Rejected',
};

/** Status as words. Volunteers never see "Overdue": for them it is an open tag. */
export function tagStatusWord(status: TagStatus, role: Profile['role']): string {
  if (status === 'overdue' && role !== 'contractor') return TAG_WORDS.open;
  return TAG_WORDS[status];
}

export const dropoffStatusWord = (s: DropoffStatus) => (s === 'full' ? 'Full' : s === 'out_of_service' ? 'Out of service' : 'Available');

export const SURFACE_WORDS = { sidewalk: 'Sidewalk', tree_pit: 'Tree pit', grass: 'Grass', curb: 'Curb' } as const;
export const SIZE_WORDS = { small: 'Small', large: 'Large' } as const;

export function tagDetailLine(tag: Pick<Tag, 'size' | 'surface'>): string {
  return ['Tag', tag.size ? SIZE_WORDS[tag.size] : null, tag.surface ? SURFACE_WORDS[tag.surface] : null].filter(Boolean).join(' · ');
}

export type MarkKind = 'new' | 'aging' | 'overdue';

/** Which tag mark to draw: black new, blue aging, orange overdue (overdue only for contractors). */
export function markKind(tag: Pick<Tag, 'status'>, ageMinutes: number, role: Profile['role']): MarkKind {
  if (tag.status === 'overdue' && role === 'contractor') return 'overdue';
  return ageMinutes > RULES.agingMinutes || tag.status !== 'open' ? 'aging' : 'new';
}

// ---- 25 m check -----------------------------------------------------------------------------

export type OnSiteCheck = { ok: true; distanceM: number } | { ok: false; distanceM: number };

/** The on-site rule, from lib/rules/geo. Always returns the measured distance, pass or fail. */
export function checkOnSite(here: Point, target: Point): OnSiteCheck {
  const d = Math.round(distanceM(here, target));
  return withinOnSiteRadius(here, target) ? { ok: true, distanceM: d } : { ok: false, distanceM: d };
}

export const tooFarMessage = (metres: number) =>
  `You are ${Math.round(metres)} m away. Get within ${RULES.onSiteRadiusM} m and try again.`;

/** Demo only: a point a few metres north of the target, well inside the on-site radius. */
export const DEMO_OFFSET_M = Math.round(RULES.onSiteRadiusM / 4);
export function demoPointNear(target: Point, offsetM: number = DEMO_OFFSET_M): Point {
  return { lat: target.lat + offsetM / 111_320, lng: target.lng, accuracyM: 5 };
}

// ---- Errors ---------------------------------------------------------------------------------

export function errorMessage(e: unknown): string {
  if (e instanceof DataError) {
    switch (e.code) {
      case 'too_far': {
        const d = e.detail?.distanceM;
        return typeof d === 'number' ? tooFarMessage(d) : `You are too far away. Get within ${RULES.onSiteRadiusM} m and try again.`;
      }
      case 'already_claimed': return "Someone is already on this one. No harm done.";
      case 'bad_transition': return 'This tag changed while you were looking. Go back to the queue and check.';
      case 'forbidden': return e.message && e.message !== 'forbidden' ? `${e.message}.` : "That one isn't yours to change.";
      case 'not_found': return "Can't find that anymore.";
      default: return 'Something went wrong. Try again.';
    }
  }
  return 'Something went wrong. Try again.';
}

// ---- Alerts (C3) ----------------------------------------------------------------------------

/** Alerts that only contractors get. Volunteers get no dispatches and no overdue alerts (V1). */
export const CONTRACTOR_ALERTS: NotificationType[] = ['new_tag', 'tag_dispatched', 'tag_overdue', 'dropoff_full'];

export function alertCopy(type: NotificationType): { title: string; overdue: boolean } {
  switch (type) {
    case 'new_tag': return { title: 'New tag in your zone', overdue: false };
    case 'tag_dispatched': return { title: 'Dispatched to you', overdue: false };
    case 'tag_overdue': return { title: 'Tag overdue', overdue: true };
    case 'dropoff_full': return { title: 'Drop-off reported full', overdue: false };
    default: return { title: 'Update', overdue: false };
  }
}

/** Unread alerts this role may see, newest first. Volunteers: none, whatever is in the store. */
export function visibleAlerts(role: Profile['role'], all: AppNotification[]): AppNotification[] {
  if (role !== 'contractor') return [];
  return all.filter((n) => !n.readAt && CONTRACTOR_ALERTS.includes(n.type)).sort((a, b) => b.at.localeCompare(a.at));
}

export function alertHref(n: Pick<AppNotification, 'tagId' | 'dropoffId'>): string | null {
  if (n.tagId) return `/op/job/${n.tagId}`;
  if (n.dropoffId) return `/op/dropoff/${n.dropoffId}`;
  return null;
}

// ---- Navigation -----------------------------------------------------------------------------

export function isApplePlatform(userAgent: string, platform = '', touchPoints = 0): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && touchPoints > 1);
}

export function mapsUrl(p: Point, apple: boolean): string {
  return apple
    ? `https://maps.apple.com/?daddr=${p.lat},${p.lng}&dirflg=w`
    : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`;
}
