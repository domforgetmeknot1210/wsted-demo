import { latLngToCell } from 'h3-js';
import type { Point, Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { SERVICE_AREA } from '@/lib/geo/neighborhood';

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

/** Williamsburg and Greenpoint. Reports outside it are refused with `outside_area`. */
export function insideServiceArea(p: Point): boolean {
  return pointInPolygon(p, SERVICE_AREA);
}

/** Metres from a point to the nearest edge of a ring. Flat-earth maths, which is plenty at this size. */
function distanceToRingM(p: Point, ring: [number, number][]): number {
  const k = Math.cos(rad(p.lat));
  const xy = ring.map(([lng, lat]) => [rad(lng - p.lng) * k * R, rad(lat - p.lat) * R]);
  return Math.min(...xy.slice(1).map(([bx, by], i) => {
    const [ax, ay] = xy[i];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(ax + t * dx, ay + t * dy);
  }));
}

/** The zone a report belongs to. The zones are rough boxes with gaps at the edges, so inside the area the nearest one takes it. */
export function reportZone(p: Point, zones: Zone[]): Zone | undefined {
  if (!insideServiceArea(p)) return undefined;
  return zoneFor(p, zones) ?? [...zones].sort((a, b) => distanceToRingM(p, a.polygon) - distanceToRingM(p, b.polygon))[0];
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
