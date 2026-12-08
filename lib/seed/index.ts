// Public entry point for the demo seed. Both entry points return the same data for the same inputs.
import type { SeedData } from '@/lib/data/types';
import { DEFAULT_SEED, generateSeed } from './generate';

export { generateSeed, DEFAULT_SEED, STREET_GRID } from './generate';

/** Fixed reference time for the demo. Reset demo always restores data relative to this instant. */
export const DEMO_NOW = '2026-12-08T14:30:00.000Z';

export const DEMO_ACCOUNTS = {
  resident: 'resident-1',
  contractor: 'contractor-1',
  volunteer: 'volunteer-1',
  admin: 'admin',
} as const;

function buildDemoSeed(): SeedData {
  return generateSeed({ now: DEMO_NOW, seed: DEFAULT_SEED });
}

/** Data for the local (Dexie) store. Same output as seedSupabase. */
export function seedLocal(): SeedData {
  return buildDemoSeed();
}

/** Data for the Supabase store. Same output as seedLocal. */
export function seedSupabase(): SeedData {
  return buildDemoSeed();
}
