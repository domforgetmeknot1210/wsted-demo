// Pure helpers for the operator screens. No React, no storage: unit-tested in tests/operator/.
import { DataError } from '@/lib/data/errors';
import type { QueueItem } from '@/lib/data/DataStore';
import type { AppNotification, Dropoff, NotificationType, Point, Profile, Tag } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { distanceM, withinOnSiteRadius } from '@/lib/rules/geo';
import { DROPOFF_STATUS_WORDS, tagDetails } from '@/lib/ui/status';

// Status words, size and surface words, and the demo location live in lib/ui; screens import them from there.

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

export const dropoffStatusWord = (s: Dropoff['status']) => DROPOFF_STATUS_WORDS[s];

export function tagDetailLine(tag: Pick<Tag, 'size' | 'surface'>): string {
  return ['Tag', tagDetails(tag)].filter(Boolean).join(' · ');
}

export type MarkKind = 'new' | 'aging' | 'overdue';

/** Which tag mark to draw: black new, yellow aging, orange overdue (overdue only for contractors). */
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

// ---- Errors ---------------------------------------------------------------------------------

/** The device could not give a position (denied, unavailable, timed out). Carries no text of its own for the screen. */
export class LocationError extends Error {
  constructor() { super('location unavailable'); this.name = 'LocationError'; }
}

export const LOCATION_FAILED = "Can't read your location. Turn on location access (or use demo location) and try again.";

/** Words for an error, chosen by its code. Never the raw error message. */
export function errorMessage(e: unknown): string {
  if (e instanceof LocationError) return LOCATION_FAILED;
  if (e instanceof DataError) {
    switch (e.code) {
      case 'too_far': {
        const d = e.detail?.distanceM;
        return typeof d === 'number' ? tooFarMessage(d) : `You are too far away. Get within ${RULES.onSiteRadiusM} m and try again.`;
      }
      case 'already_claimed': return 'Someone is already on this one. No harm done.';
      case 'bad_transition': return 'This tag changed while you were looking. Go back to the queue and check.';
      case 'forbidden': return "That one isn't yours to change.";
      case 'bad_photo': return "We couldn't use that photo. Retake it and try again.";
      case 'not_found': return "Can't find that anymore.";
      case 'rate_limited': return 'Too many tries in a row. Wait a moment and try again.';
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

/** What the in-app banner draws. Contractors: store notifications. Volunteers: V3 nearby tags. Neither needs web push. */
export interface BannerAlert { id: string; title: string; overdue: boolean; href: string | null; at: string }

export function notificationBanner(n: AppNotification): BannerAlert {
  const { title, overdue } = alertCopy(n.type);
  return { id: n.id, title, overdue, href: alertHref(n), at: n.at };
}

/** V1: a volunteer with no location sees no tags at all (the store returns an empty queue). */
export const NO_LOCATION_TITLE = 'Turn on location (or use demo location) to see nearby tags';

// ---- V3 nearby alerts -------------------------------------------------------------------------

/** Open tags in the volunteer's queue that they have not been told about. Overdue counts as open: volunteers never see "overdue". */
export function newNearbyTags(seen: ReadonlySet<string>, items: QueueItem[], myId: string): Tag[] {
  return items
    .map((i) => i.tag)
    .filter((t): t is Tag => !!t && (t.status === 'open' || t.status === 'overdue') && t.assigneeId !== myId && !seen.has(t.id));
}

export function nearbyBanner(item: Pick<QueueItem, 'distanceM'> & { tag: Tag }, at: string): BannerAlert {
  const dist = formatDistance(item.distanceM);
  return { id: `nearby-${item.tag.id}`, title: `New tag nearby${dist ? `, ${dist} away` : ''}`, overdue: false, href: `/op/job/${item.tag.id}`, at };
}

// ---- C1 shift -----------------------------------------------------------------------------------

/** The shift toggle reads the stored profile, so a contractor seeded on shift opens already on. */
export function shiftCopy(me: Pick<Profile, 'onShift'>): { on: boolean; title: string; hint: string } {
  const on = !!me.onShift;
  return on
    ? { on, title: 'On shift', hint: 'You get dispatches and alerts.' }
    : { on, title: 'Off shift', hint: 'No dispatches or alerts until you start a shift.' };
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
