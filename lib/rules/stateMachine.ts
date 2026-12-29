// The only place tag and drop-off statuses change. Every change returns the event to write.
import type { Dropoff, DropoffStatus, StatusEvent, Tag, TagStatus } from '@/lib/data/types';
import { DataError } from '@/lib/data/errors';

const TAG_MOVES: Record<TagStatus, TagStatus[]> = {
  reported: ['open', 'rejected'],
  open: ['assigned', 'overdue'],
  overdue: ['assigned'],
  assigned: ['on_site', 'open', 'not_cleanable'],
  on_site: ['cleaned', 'not_cleanable'],
  cleaned: [],
  not_cleanable: [],
  rejected: [],
};

/** What an admin may do on top: close any active tag, while the crew side is parked. */
const ADMIN_TAG_MOVES: Partial<Record<TagStatus, TagStatus[]>> = {
  open: ['cleaned', 'rejected'],
  overdue: ['cleaned', 'rejected'],
  assigned: ['cleaned', 'rejected'],
  on_site: ['rejected'],
};

/** What a crew member with a code may do on top: say what they found, without accepting and arriving first. */
const CREW_TAG_MOVES: Partial<Record<TagStatus, TagStatus[]>> = {
  open: ['cleaned', 'not_cleanable'],
  overdue: ['cleaned', 'not_cleanable'],
};
export type MovedBy = 'admin' | 'crew';
const EXTRA_MOVES: Record<MovedBy, typeof ADMIN_TAG_MOVES> = { admin: ADMIN_TAG_MOVES, crew: CREW_TAG_MOVES };

const DROPOFF_MOVES: Record<DropoffStatus, DropoffStatus[]> = {
  available: ['full', 'out_of_service'],
  full: ['available', 'out_of_service'],
  out_of_service: ['available'],
};

export const CLOSED_TAG_STATUSES: TagStatus[] = ['cleaned', 'not_cleanable', 'rejected'];
export const ACTIVE_TAG_STATUSES: TagStatus[] = ['open', 'overdue', 'assigned', 'on_site'];

export const canTransitionTag = (from: TagStatus, to: TagStatus, by?: MovedBy) => TAG_MOVES[from].includes(to) || (!!by && !!EXTRA_MOVES[by][from]?.includes(to));
export const canTransitionDropoff = (from: DropoffStatus, to: DropoffStatus) => DROPOFF_MOVES[from].includes(to);

let seq = 0;
export const newId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** The first event of every tag: it enters the machine as Reported. */
export function reportTag(tag: Tag, actorId: string, at: string): { tag: Tag; event: StatusEvent } {
  const next: Tag = { ...tag, status: 'reported', createdAt: at };
  const event: StatusEvent = { id: newId('ev'), subject: 'tag', subjectId: tag.id, actorId, from: null, to: 'reported', at };
  return { tag: next, event };
}

export function transitionTag(
  tag: Tag, to: TagStatus, actorId: string, at: string, meta?: Record<string, unknown>, by?: MovedBy,
): { tag: Tag; event: StatusEvent } {
  if (!canTransitionTag(tag.status, to, by)) {
    throw new DataError('bad_transition', `Tag cannot go from ${tag.status} to ${to}`, { from: tag.status, to });
  }
  const next: Tag = { ...tag, status: to };
  if (to === 'assigned') next.assignedAt = at;
  if (to === 'open' && tag.status === 'assigned') {
    delete next.assigneeId;
    delete next.claimedUntil;
    delete next.assignedAt;
  }
  if (to === 'cleaned') next.cleanedAt = at;
  const event: StatusEvent = { id: newId('ev'), subject: 'tag', subjectId: tag.id, actorId, from: tag.status, to, at, meta };
  return { tag: next, event };
}

export function transitionDropoff(
  dropoff: Dropoff, to: DropoffStatus, actorId: string, at: string, meta?: Record<string, unknown>,
): { dropoff: Dropoff; event: StatusEvent } {
  if (!canTransitionDropoff(dropoff.status, to)) {
    throw new DataError('bad_transition', `Drop-off cannot go from ${dropoff.status} to ${to}`, { from: dropoff.status, to });
  }
  const next: Dropoff = { ...dropoff, status: to };
  if (dropoff.status === 'full' && to === 'available') next.lastServicedAt = at;
  const event: StatusEvent = { id: newId('ev'), subject: 'dropoff', subjectId: dropoff.id, actorId, from: dropoff.status, to, at, meta };
  return { dropoff: next, event };
}
