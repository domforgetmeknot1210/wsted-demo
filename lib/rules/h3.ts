// Kept apart from geo.ts: the hexagon library is large, and most screens only need distances and zones.
import { latLngToCell } from 'h3-js';
import type { Point } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';

export function h3For(p: Point, res: number = RULES.h3Resolution): string {
  return latLngToCell(p.lat, p.lng, res);
}
