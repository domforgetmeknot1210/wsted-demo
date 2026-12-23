// What a logged spot counts as: a test or real, how much waste is near someone, and how an admin rates one.
import type { Bounds, Point, PublicTag, Tag, TagCleaning, TagRating, TagSize } from '@/lib/data/types';
import { RULES } from './config';
import { distanceM } from './geo';

/** Not real waste: marked as a test, or one of the made-up samples (nothing a phone sent is a sample). */
export const isTest = (t: Pick<Tag, 'live' | 'test'>) => t.test ?? !t.live;

export type WasteLevel = 0 | 1 | 2 | 3;

/** 0 clear, 1 mostly clean, 2 watch your step, 3 heavy. */
export const wasteLevel = (spots: number): WasteLevel => RULES.wasteLevels.filter((from) => spots >= from).length as WasteLevel;

/** Spots still on the street, tests left out: within a short walk of `here`, or inside `view` when there is no location. */
export function countWaste(tags: Pick<PublicTag, 'point' | 'status' | 'test'>[], where: { here: Point } | { view: Bounds }): number {
  const inside = 'here' in where
    ? (p: Point) => distanceM(where.here, p) <= RULES.wasteNearM
    : (p: Point) => p.lat <= where.view.north && p.lat >= where.view.south && p.lng <= where.view.east && p.lng >= where.view.west;
  return tags.filter((t) => t.status !== 'cleaned' && !t.test && inside(t.point)).length;
}

export const SIZES: TagSize[] = ['small', 'medium', 'large'];
export const CLEANINGS: TagCleaning[] = ['easy', 'tricky', 'hard'];

/** The admin's two ratings, or null when either is not one of the choices. */
export function cleanRating(r: unknown): TagRating | null {
  const { size, cleaning } = (r ?? {}) as Partial<TagRating>;
  return SIZES.includes(size!) && CLEANINGS.includes(cleaning!) ? { size: size!, cleaning: cleaning! } : null;
}
