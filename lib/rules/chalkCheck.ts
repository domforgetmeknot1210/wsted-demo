// Crew photos and their chalk: a ring with a number means waste is here, a tick beside the number means it was cleaned.
// The crew member's tap stays the record. This only finds photos that say something else, so an admin can look.
import type { PhotoQuality } from './photoCheck';
import { RULES } from './config';

export interface ChalkRead {
  photo: PhotoQuality;
  ring: 'yes' | 'no' | 'unsure';
  tick: 'yes' | 'no' | 'unsure';
  waste: 'yes' | 'no' | 'unsure';
  /** The chalked number, only when it could be read. Never a guess. */
  number?: number;
}

const answer = (v: unknown): 'yes' | 'no' | 'unsure' => (v === 'yes' || v === 'no' ? v : 'unsure');

/** Turns whatever came back into a safe reading. Anything unexpected becomes "can't tell". */
export function readChalk(v: unknown): ChalkRead | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const a = v as Record<string, unknown>;
  const photo = (['clear', 'blurry', 'dark', 'far'] as const).find((x) => x === a.photo) ?? 'clear';
  const n = a.number;
  const number = typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= RULES.maxSpotNumber ? n : undefined;
  return { photo, ring: answer(a.ring), tick: answer(a.tick), waste: answer(a.waste), ...(number ? { number } : {}) };
}

export type ChalkFlag = 'already_ticked' | 'no_waste' | 'no_tick' | 'waste_left' | 'other_number';
export interface CrewTap { did: 'logged' | 'cleaned'; spotNumber?: number }

/**
 * Where a photo disagrees with what the crew member tapped. "Can't tell" is not a disagreement, and a photo too poor to
 * judge has none, so an admin is only asked about something the check really saw.
 */
export function chalkFlags(tap: CrewTap, seen: ChalkRead | null): ChalkFlag[] {
  if (!seen || seen.photo === 'blurry' || seen.photo === 'dark') return [];
  const flags: ChalkFlag[] = [];
  if (tap.did === 'logged') {
    if (seen.tick === 'yes') flags.push('already_ticked');
    if (seen.waste === 'no') flags.push('no_waste');
  } else {
    if (seen.tick === 'no') flags.push('no_tick');
    if (seen.waste === 'yes') flags.push('waste_left');
  }
  if (tap.spotNumber !== undefined && seen.number !== undefined && seen.number !== tap.spotNumber) flags.push('other_number');
  return flags;
}

/** One sentence for each, for the admin who looks. */
export function chalkWords(flag: ChalkFlag, tap: CrewTap, seen: ChalkRead): string {
  switch (flag) {
    case 'already_ticked': return 'Logged as waste, but the chalk has a tick.';
    case 'no_waste': return 'Logged as waste, but no waste was seen.';
    case 'no_tick': return 'Marked cleaned, but no tick was seen.';
    case 'waste_left': return 'Marked cleaned, but it looks like waste is still there.';
    case 'other_number': return `Saved as number ${tap.spotNumber}, but the chalk looks like ${seen.number}.`;
  }
}
