import { latLngToCell } from 'h3-js';
import type { Point, Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { DEMO_AREA } from '@/lib/geo/williamsburg';

const R = 6371008.8; // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres (haversine). */
export function distanceM(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Ray-casting test; polygon is a ring of [lng, lat]. */
export function pointInPolygon(p: Point, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function zoneFor(p: Point, zones: Zone[]): Zone | undefined {
  return zones.find((z) => pointInPolygon(p, z.polygon));
}

export function insideDemoArea(p: Point): boolean {
  return pointInPolygon(p, DEMO_AREA);
}

export function h3For(p: Point, res: number = RULES.h3Resolution): string {
  return latLngToCell(p.lat, p.lng, res);
}

/** Leeway for a fix the phone itself calls inexact. Capped, because the number comes from the phone. */
export function accuracyLeewayM(here: Point): number {
  const a = here.accuracyM;
  return typeof a === 'number' && a > 0 ? Math.min(a, RULES.onSiteAccuracyAllowanceM) : 0;
}

/** The on-site rule: within the radius, once the fix's own inexactness is allowed for. */
export function withinOnSiteRadius(here: Point, target: Point): boolean {
  return distanceM(here, target) - accuracyLeewayM(here) <= RULES.onSiteRadiusM;
}
