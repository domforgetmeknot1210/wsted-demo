// Where WSTED takes reports, and what the resident map shows: Williamsburg and Greenpoint, Brooklyn.
import type { Point, Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';

type Ring = [number, number][]; // [lng, lat]

/**
 * All of Williamsburg and Greenpoint: Brooklyn Community District 1, whose board gives its limits as Newtown Creek
 * (north and east), English Kills and the Queens line (east), Flushing Avenue (south), and Williamsburg Street, Kent
 * Avenue, Division Avenue, Wallabout Channel and the East River (west). nyc.gov/site/brooklyncb1/about/about-bkcb1.page
 * Drawn by hand from that description and checked against known addresses, so an edge can be off by about a block. It
 * leans outward: both sides of Flushing Avenue are in, and the water edges sit out in the river and the creek, so a
 * phone that places you a little off the shore still counts.
 */
export const SERVICE_AREA: Ring = [
  // Flushing Avenue, west to east, half a block south of it
  [-73.9622, 40.6976], [-73.9560, 40.6986], [-73.9501, 40.6993], [-73.9410, 40.6997], [-73.9336, 40.7019],
  [-73.9311, 40.7030], [-73.9286, 40.7043], [-73.9263, 40.7055],
  // the Queens line, up to Metropolitan and Onderdonk Avenues, then into Newtown Creek
  [-73.9226, 40.7080], [-73.9217, 40.7112], [-73.9226, 40.7142], [-73.9226, 40.7165],
  // Newtown Creek, by its bridges: Grand Street, Kosciuszko, Greenpoint Avenue, Pulaski
  [-73.9237, 40.7200], [-73.9262, 40.7252], [-73.9286, 40.7284], [-73.9340, 40.7303], [-73.9404, 40.7333],
  [-73.9462, 40.7378], [-73.9526, 40.7393], [-73.9560, 40.7396], [-73.9625, 40.7396],
  // the East River, north to south
  [-73.9668, 40.7310], [-73.9672, 40.7240], [-73.9718, 40.7165], [-73.9738, 40.7105], [-73.9722, 40.7066],
  // Division Avenue to Kent Avenue, then Kent Avenue and Williamsburg Street; the Navy Yard stays out
  [-73.9694, 40.7062], [-73.9686, 40.7044], [-73.9640, 40.7012], [-73.9622, 40.6976],
];

/** The database holds four Williamsburg zones. Greenpoint is listed here, so nothing in the database has to change. */
export const GREENPOINT: Zone = {
  id: 'greenpoint', name: 'Greenpoint', overdueMinutes: RULES.overdueMinutes,
  // North of the North Side zone, and north of Meeker Avenue east of it
  polygon: [
    [-73.9675, 40.7235], [-73.9450, 40.7235], [-73.9450, 40.7190], [-73.9320, 40.7247], [-73.9262, 40.7262],
    [-73.9286, 40.7284], [-73.9340, 40.7303], [-73.9404, 40.7333], [-73.9462, 40.7378], [-73.9526, 40.7393],
    [-73.9560, 40.7396], [-73.9625, 40.7396], [-73.9668, 40.7310], [-73.9675, 40.7235],
  ],
};

/** The stored zones plus Greenpoint. A stored Greenpoint wins, and an empty store stays empty. */
export const withGreenpoint = (stored: Zone[]): Zone[] =>
  !stored.length || stored.some((z) => z.id === GREENPOINT.id) ? stored : [...stored, GREENPOINT];

const WEST = -73.98, EAST = -73.92, SOUTH = 40.695, NORTH = 40.745;

export const NEIGHBORHOOD_VIEW = { center: [-73.9475, 40.7185] as [number, number], zoom: 13 };
/** The map cannot be dragged further than this. */
export const MAP_LIMITS: [[number, number], [number, number]] = [[WEST - 0.02, SOUTH - 0.015], [EAST + 0.02, NORTH + 0.015]];
/** Near enough for the map to follow: a little wider than the area reports are taken from. */
export const inNeighborhood = (p: Pick<Point, 'lat' | 'lng'>) => p.lng >= WEST && p.lng <= EAST && p.lat >= SOUTH && p.lat <= NORTH;
