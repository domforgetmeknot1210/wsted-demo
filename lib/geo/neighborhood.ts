// What the resident map shows: Williamsburg and Greenpoint, a little wider than the area reports are taken from.
import type { Point } from '@/lib/data/types';

const WEST = -73.98, EAST = -73.92, SOUTH = 40.695, NORTH = 40.745;

export const NEIGHBORHOOD_VIEW = { center: [-73.9535, 40.7185] as [number, number], zoom: 13.6 };
/** The map cannot be dragged further than this. */
export const MAP_LIMITS: [[number, number], [number, number]] = [[WEST - 0.02, SOUTH - 0.015], [EAST + 0.02, NORTH + 0.015]];
export const inNeighborhood = (p: Pick<Point, 'lat' | 'lng'>) => p.lng >= WEST && p.lng <= EAST && p.lat >= SOUTH && p.lat <= NORTH;
