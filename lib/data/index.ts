// Picks the data build from NEXT_PUBLIC_DATA. Screens import getStore() and nothing below it.
import type { DataStore } from './DataStore';
import { LocalStore } from './LocalStore';
import { sanitizePhoto } from '@/lib/media/sanitizePhoto';

let store: DataStore | null = null;

export function getStore(): DataStore {
  if (store) return store;
  const kind = process.env.NEXT_PUBLIC_DATA ?? 'local';
  if (kind === 'supabase') throw new Error('The Supabase build arrives in Phase 4. Set NEXT_PUBLIC_DATA=local.');
  store = new LocalStore({ sanitizePhoto });
  return store;
}

export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
export type { DataStore } from './DataStore';
