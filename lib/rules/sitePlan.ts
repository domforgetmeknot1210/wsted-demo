// Where a building's spots cluster, and a small plan of them that prints without a map (pure).
import type { Point } from '@/lib/data/types';
import { RULES } from './config';
import { distanceM } from './geo';

/**
 * Groups of two spots or more, each within RULES.clusterRadiusM of the spot in the middle. The largest group is taken
 * first and a spot is in one group only. Gives positions in the list that came in.
 */
export function clusterSpots(points: Point[]): number[][] {
  const left = new Set(points.keys());
  const groups: number[][] = [];
  while (left.size) {
    let best: number[] = [];
    for (const i of left) {
      const near = [...left].filter((j) => distanceM(points[i], points[j]) <= RULES.clusterRadiusM);
      if (near.length > best.length) best = near;
    }
    if (best.length < 2) break;
    groups.push(best);
    best.forEach((i) => left.delete(i));
  }
  return groups;
}

export interface SitePlan { width: number; height: number; outline: [number, number][]; spots: [number, number][] }

/** Meters east and south of the top left corner, with a margin, so one unit on the plan is one meter. North is up. */
export function sitePlan(points: Point[], outline: [number, number][] = [], margin = 8): SitePlan | null {
  const all = [...points.map((p): [number, number] => [p.lng, p.lat]), ...outline];
  if (!all.length) return null;
  const west = Math.min(...all.map((c) => c[0]));
  const north = Math.max(...all.map((c) => c[1]));
  const place = ([lng, lat]: [number, number]): [number, number] => [
    margin + distanceM({ lat: north, lng: west }, { lat: north, lng }),
    margin + distanceM({ lat: north, lng: west }, { lat, lng: west }),
  ];
  const at = all.map(place);
  return {
    width: Math.max(...at.map((c) => c[0])) + margin, height: Math.max(...at.map((c) => c[1])) + margin,
    spots: at.slice(0, points.length), outline: at.slice(points.length),
  };
}
