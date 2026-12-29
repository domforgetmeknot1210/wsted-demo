// The team's own labels on a spot: the number chalked or stenciled beside it, and the building it belongs to.
// Only admins see them. Phones send JSON, so every value is checked here before it is stored.
import type { Building, Tag } from '@/lib/data/types';
import { RULES } from './config';
import { isTest } from './spots';
import { CLOSED_TAG_STATUSES } from './stateMachine';

/** A whole number from 1 to the highest the stencil allows, or null. */
export function cleanSpotNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= RULES.maxSpotNumber ? v : null;
}

/** One line, no doubled spaces. Null when nothing is left or it is too long. */
export function cleanBuildingName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const name = v.replace(/\s+/g, ' ').trim();
  return name && name.length <= RULES.buildingNameMaxLength ? name : null;
}

/** Two buildings with the same name could not be told apart, so capitals don't make a new one. */
export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const sortBuildings = (list: Building[]) => [...list].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));

type Labelled = Pick<Tag, 'id' | 'status' | 'spotNumber' | 'buildingId' | 'live' | 'test'>;

/**
 * Is this spot's number already on another spot at the same building that is still on the street? Numbers start again
 * each round, so a closed spot gives its number back. A test never holds a number a real spot needs.
 */
export function numberTaken(spot: Labelled, others: Labelled[]): boolean {
  if (spot.spotNumber === undefined || CLOSED_TAG_STATUSES.includes(spot.status)) return false;
  return others.some((o) => o.id !== spot.id && !CLOSED_TAG_STATUSES.includes(o.status)
    && o.spotNumber === spot.spotNumber && o.buildingId === spot.buildingId && isTest(o) === isTest(spot));
}
