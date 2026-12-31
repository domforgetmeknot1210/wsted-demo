// The words for every status, shared by all roles so the same state reads the same everywhere.
import type { Dropoff, DropoffStatus, Role, Tag, TagCleaning, TagSize, TagStatus, TagSurface, TrainingKind, TrainingPlace } from '@/lib/data/types';

import { RULES } from '@/lib/rules/config';

const TAG_WORDS: Record<TagStatus, string> = {
  reported: 'In review',
  open: 'Open',
  overdue: 'Overdue',
  assigned: 'Assigned',
  on_site: 'Crew on site',
  cleaned: 'Cleaned',
  not_cleanable: 'Not cleanable',
  rejected: 'Not accepted',
};

/** Residents and volunteers never see "Overdue": for them it is simply open. */
export function tagStatusWord(status: TagStatus, viewer: Role = 'admin'): string {
  if (status === 'overdue' && (viewer === 'resident' || viewer === 'volunteer')) return TAG_WORDS.open;
  return TAG_WORDS[status];
}

export const DROPOFF_STATUS_WORDS: Record<DropoffStatus, string> = {
  available: 'Available',
  full: 'Full',
  out_of_service: 'Out of service',
};

export const SIZE_WORDS: Record<TagSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };
export const CLEANING_WORDS: Record<TagCleaning, string> = { easy: 'Easy', tricky: 'Tricky', hard: 'Hard' };
export const CLEANING_NOTES: Record<TagCleaning, string> = { easy: 'A bag will do', tricky: 'Needs a scraper or water', hard: 'Needs a crew' };
/** What each size means, for the admin rating a photo that has been checked. Follows the line in the rules. */
export const SIZE_NOTES: Record<TagSize, string> = { small: `One grab, up to ${RULES.oneGrabInches} inches`, medium: `One bag, wider than ${RULES.oneGrabInches} inches`, large: 'More than one bag' };
export const SURFACE_WORDS: Record<TagSurface, string> = { sidewalk: 'Sidewalk', tree_pit: 'Tree pit', grass: 'Grass', curb: 'Curb' };

export const TRAINING_PLACE_WORDS: Record<TrainingPlace, string> = { sidewalk: 'Sidewalk', tree_pit: 'Tree pit', curb: 'Curb or street', park: 'Park', private: 'Private property' };
export const TRAINING_KIND_WORDS: Record<TrainingKind, string> = { waste: 'Waste', no_waste: 'No waste', unclear: 'Hard to judge' };

export const CLOSED_REASON_WORDS: Record<NonNullable<Tag['closedReason']>, string> = {
  not_found: 'Not found',
  inaccessible: "Can't reach it",
  hazardous: 'Hazardous',
};

export const REJECT_REASON_WORDS = { spam: 'Spam', duplicate: 'Duplicate' } as const;

/** "Large · Tree pit", or "" when neither is known. */
export function tagDetails(tag: Pick<Tag, 'size' | 'surface'>): string {
  return [tag.size && SIZE_WORDS[tag.size], tag.surface && SURFACE_WORDS[tag.surface]].filter(Boolean).join(' · ');
}

/** "Large, hard to clean", or "" for a spot nobody has rated. */
export function ratingWords(tag: Pick<Tag, 'size' | 'cleaning'>): string {
  return tag.size && tag.cleaning ? `${SIZE_WORDS[tag.size]}, ${CLEANING_WORDS[tag.cleaning].toLowerCase()} to clean` : '';
}

export function dropoffStatusWord(d: Pick<Dropoff, 'status'>): string {
  return DROPOFF_STATUS_WORDS[d.status];
}
