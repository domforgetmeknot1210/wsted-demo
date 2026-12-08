// One definition of demo mode and the demo location, shared by every role.
import type { Point } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { distanceM, withinOnSiteRadius } from '@/lib/rules/geo';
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

/** How far "Use demo location" scatters residents around DEMO_SPOT, so back-to-back demo reports are not duplicates. */
export const DEMO_SCATTER_M = 90;

/**
 * DEMO_SPOT moved 20 to 90 m, a different direction each time (steps of 137.5°), so back-to-back demo reports
 * land at least 15 m apart and are never flagged as duplicates. Call it from a click handler, not during render.
 */
export function scatteredDemoSpot(step: number = nextScatterStep()): Point {
  const r = 20 + (step % 4) * ((DEMO_SCATTER_M - 20) / 3); // rings at 20, 43, 67 and 90 m
  const a = (step * 137.5 * Math.PI) / 180;
  const lat = DEMO_SPOT.lat + (r * Math.cos(a)) / 111_320;
  const lng = DEMO_SPOT.lng + (r * Math.sin(a)) / (111_320 * Math.cos((DEMO_SPOT.lat * Math.PI) / 180));
  return { lat, lng, accuracyM: 5 };
}

function nextScatterStep(): number {
  if (typeof localStorage === 'undefined') return 0;
  // Start each phone at its own step (from its device id), so phones in one demo spread out too.
  const device = localStorage.getItem('wsted.device') ?? '';
  let seed = 0;
  for (const ch of device) seed = (seed * 31 + ch.charCodeAt(0)) % 997;
  const n = Number(localStorage.getItem('wsted.demoStep') ?? (device ? seed : Math.floor(Math.random() * 997))) + 1;
  localStorage.setItem('wsted.demoStep', String(n % 1000));
  return n;
}

/** A point `offsetM` metres north of the target. */
export function demoPointNear(target: Point, offsetM: number = DEMO_OFFSET_M): Point {
  return { lat: target.lat + offsetM / 111_320, lng: target.lng, accuracyM: 5 };
}

/** True when `here` is one of the scattered demo spots (so the demo-location control shows as on). */
export function atDemoSpot(here: Point | null | undefined): boolean {
  return !!here && distanceM(here, DEMO_SPOT) <= DEMO_SCATTER_M + 5;
}

/** True when `here` is within the on-site radius of `target` (what "at this spot" means on screen). */
export function isAt(here: Point | null | undefined, target: Point): boolean {
  return !!here && withinOnSiteRadius(here, target);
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
