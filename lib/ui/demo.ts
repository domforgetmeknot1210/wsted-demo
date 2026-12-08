// One definition of demo mode and the demo location, shared by every role.
import type { Point } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { distanceM } from '@/lib/rules/geo';
import { DEMO_SPOT } from '@/lib/seed/accounts';

export function isDemoMode(flag: string | undefined, nodeEnv: string | undefined): boolean {
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return nodeEnv === 'development';
}

// Literal env reads so the bundler inlines them in the browser build.
export const DEMO_MODE = isDemoMode(process.env.NEXT_PUBLIC_DEMO_MODE, process.env.NODE_ENV);

/** sessionStorage key for the demo location; per tab, like the demo account. */
export const DEMO_LOCATION_KEY = 'wsted.demoLocation';

/** Metres from the target that "Use demo location" places you: well inside the on-site radius. */
export const DEMO_OFFSET_M = Math.round(RULES.onSiteRadiusM / 4);

export { DEMO_SPOT };

/** A point `offsetM` metres north of the target. */
export function demoPointNear(target: Point, offsetM: number = DEMO_OFFSET_M): Point {
  return { lat: target.lat + offsetM / 111_320, lng: target.lng, accuracyM: 5 };
}

/** True when `here` is within the on-site radius of `target` (what "at this spot" means on screen). */
export function isAt(here: Point | null | undefined, target: Point): boolean {
  return !!here && distanceM(here, target) <= RULES.onSiteRadiusM;
}

export function readDemoLocation(): Point | null {
  if (typeof sessionStorage === 'undefined') return null;
  try { const v = sessionStorage.getItem(DEMO_LOCATION_KEY); return v ? (JSON.parse(v) as Point) : null; } catch { return null; }
}

export function writeDemoLocation(p: Point | null) {
  if (typeof sessionStorage === 'undefined') return;
  if (p) sessionStorage.setItem(DEMO_LOCATION_KEY, JSON.stringify(p));
  else sessionStorage.removeItem(DEMO_LOCATION_KEY);
}

export const DEMO_LOCATION_LABEL = 'Use demo location';
export const DEMO_LOCATION_NOTE = 'Demo only: pretends you are standing here.';
