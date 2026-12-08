// Demo geography for Williamsburg, Brooklyn. Zone outlines are simplified and approximate:
// good enough to place demo data, not survey-grade boundaries.
import type { Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';

const ring = (west: number, south: number, east: number, north: number): [number, number][] => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south],
];

export const ZONES: Zone[] = [
  { id: 'waterfront', name: 'Waterfront', polygon: ring(-73.9675, 40.7045, -73.9600, 40.7235), overdueMinutes: RULES.overdueMinutes },
  { id: 'north-side', name: 'North Side', polygon: ring(-73.9600, 40.7140, -73.9450, 40.7235), overdueMinutes: RULES.overdueMinutes },
  { id: 'south-side', name: 'South Side', polygon: ring(-73.9600, 40.7030, -73.9480, 40.7140), overdueMinutes: RULES.overdueMinutes },
  { id: 'east-williamsburg', name: 'East Williamsburg', polygon: ring(-73.9480, 40.7030, -73.9350, 40.7140), overdueMinutes: RULES.overdueMinutes },
];

/** Map view that frames all four zones. */
export const WILLIAMSBURG_VIEW = { center: [-73.9535, 40.7135] as [number, number], zoom: 14 };

/** The whole demo area; reports outside it are refused with `outside_area`. */
export const DEMO_AREA = ring(-73.9675, 40.7030, -73.9350, 40.7235);
