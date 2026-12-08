// The words for every status, shared by all roles so the same state reads the same everywhere.
import type { Dropoff, DropoffStatus, Role, Tag, TagSize, TagStatus, TagSurface } from '@/lib/data/types';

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

export const SIZE_WORDS: Record<TagSize, string> = { small: 'Small', large: 'Large' };
export const SURFACE_WORDS: Record<TagSurface, string> = { sidewalk: 'Sidewalk', tree_pit: 'Tree pit', grass: 'Grass', curb: 'Curb' };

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

export function dropoffStatusWord(d: Pick<Dropoff, 'status'>): string {
  return DROPOFF_STATUS_WORDS[d.status];
}
