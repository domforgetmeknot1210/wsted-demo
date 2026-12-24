// The admin's two jobs: check that a new spot is real, then keep track of whether it is still there.
import type { Tag } from '@/lib/data/types';
import { isTest } from '@/lib/rules/spots';
import { ACTIVE_TAG_STATUSES } from '@/lib/rules/stateMachine';

/** A real report nobody has looked at yet. Generated demo spots count as checked, so they never fill this list. */
export function needsCheck(t: Pick<Tag, 'status' | 'live' | 'checkedAt'>): boolean {
  if (t.status === 'reported') return true;
  return !!t.live && !t.checkedAt && ACTIVE_TAG_STATUSES.includes(t.status);
}

/** Checked, and not cleaned or removed. */
export const onTheStreet = (t: Pick<Tag, 'status' | 'live' | 'checkedAt'>) => ACTIVE_TAG_STATUSES.includes(t.status) && !needsCheck(t);

/** When somebody last saw it: the admin's "Still there", or the report itself. */
export const lastSeenAt = (t: Pick<Tag, 'createdAt' | 'stillThereAt'>) => t.stillThereAt ?? t.createdAt;

/** To check: real spots before tests, oldest first. On the street: longest since anyone looked first. */
export function adminLists<T extends Tag>(tags: T[]): { toCheck: T[]; street: T[] } {
  return {
    toCheck: tags.filter(needsCheck).sort((a, b) => Number(isTest(a)) - Number(isTest(b)) || a.createdAt.localeCompare(b.createdAt)),
    street: tags.filter(onTheStreet).sort((a, b) => lastSeenAt(a).localeCompare(lastSeenAt(b))),
  };
}

/** When a resident at the hourly limit can log again: an hour after the oldest report that still counts. */
export function nextReportAt(createdAts: string[], now: string, limit: number): string | null {
  const hourAgo = Date.parse(now) - 3_600_000;
  const recent = createdAts.map((x) => Date.parse(x)).filter((x) => x >= hourAgo).sort((a, b) => b - a);
  return recent.length < limit ? null : new Date(recent[limit - 1] + 3_600_000).toISOString();
}
