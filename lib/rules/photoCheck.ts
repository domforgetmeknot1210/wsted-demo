// What the app makes of a photo check: an automatic look at a report's photo that suggests a rating. It only suggests.
// An admin decides, and nothing here can approve or reject a spot.
import type { TagCleaning, TagRating, TagSize } from '@/lib/data/types';
import { RULES } from './config';
import { CLEANINGS } from './spots';

export type PhotoQuality = 'clear' | 'blurry' | 'dark' | 'far';

export interface PhotoCheck {
  waste: 'yes' | 'no' | 'unsure';
  photo: PhotoQuality;
  /** Empty when the check could not tell. Never a guess. */
  size?: TagSize;
  cleaning?: TagCleaning;
  /** A person or a license plate is in the photo, so it must not be passed on. */
  people: boolean;
  plate: boolean;
  /** One sentence on what it saw, for the admin only. */
  why: string;
}

const one = <T extends string>(v: unknown, list: readonly T[]): T | undefined => list.find((x) => x === v);

/**
 * Size by the measured width: up to `oneGrabInches` is small, wider is medium. Large needs more than one bag, which a
 * width can't show, so that part is the check's own word. Without a width, its own word stands.
 */
export function sizeFrom(size: unknown, spread: unknown, oneGrab: number = RULES.oneGrabInches): TagSize | undefined {
  const own = one(size, ['small', 'medium', 'large'] as const);
  if (!own || own === 'large' || typeof spread !== 'number' || !Number.isFinite(spread) || spread <= 0) return own;
  return spread <= oneGrab ? 'small' : 'medium';
}

/** Turns whatever came back into a safe suggestion. Anything unexpected becomes "can't tell", never a rating. */
export function readCheck(answer: unknown): PhotoCheck | null {
  if (!answer || typeof answer !== 'object') return null;
  const a = answer as Record<string, unknown>;
  const said = one(a.waste, ['yes', 'no', 'unsure'] as const);
  if (!said) return null;
  const photo = one(a.photo, ['clear', 'blurry', 'dark', 'far'] as const) ?? 'clear';
  // Seeing waste in a photo it says it can't judge is a guess, so it counts as unsure.
  const waste = said === 'yes' && (photo === 'blurry' || photo === 'dark') ? 'unsure' : said;
  const size = waste === 'yes' ? sizeFrom(a.size, a.spread) : undefined;
  const cleaning = waste === 'yes' ? one(a.cleaning, CLEANINGS) : undefined;
  return {
    waste, photo, ...(size ? { size } : {}), ...(cleaning ? { cleaning } : {}),
    people: a.people === true, plate: a.plate === true,
    why: typeof a.why === 'string' ? a.why.replace(/\s+/g, ' ').trim().slice(0, 160) : '',
  };
}

const CANT_TELL: Record<PhotoQuality, string> = {
  clear: 'can’t tell if it’s waste', blurry: 'too blurry to tell', dark: 'too dark to tell', far: 'too far away to tell',
};

/** Follows "Photo check:" above the ratings. */
export const checkHeadline = (c: Pick<PhotoCheck, 'waste' | 'photo'>): string =>
  c.waste === 'yes' ? 'looks like waste' : c.waste === 'no' ? 'no waste seen' : CANT_TELL[c.photo];

/** Why the photo must stay in WSTED, or "" when nothing was seen. */
export function privateParts(c: Pick<PhotoCheck, 'people' | 'plate'>): string {
  return [c.people && 'a person', c.plate && 'a license plate'].filter(Boolean).join(' and ');
}

/** Which ratings an admin still has to pick before approving, in words, or "" when both are there. */
export function missingRating(r: Partial<TagRating>): string {
  return [!r.size && 'a size', !r.cleaning && 'a cleaning rating'].filter(Boolean).join(' and ');
}
