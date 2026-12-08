import type { Point, Tag } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { distanceM } from '@/lib/rules/geo';
import { CLOSED_TAG_STATUSES } from '@/lib/rules/stateMachine';

/** Tags still on the street within the duplicate radius and window, nearest first. */
export function findDuplicates(p: Point, tags: Tag[], now: string, cfg = RULES): Tag[] {
  const since = Date.parse(now) - cfg.duplicateWindowMinutes * 60_000;
  return tags
    .filter((t) => !CLOSED_TAG_STATUSES.includes(t.status) && Date.parse(t.createdAt) >= since)
    .map((t) => ({ t, d: distanceM(p, t.point) }))
    .filter(({ d }) => d <= cfg.duplicateRadiusM)
    .sort((a, b) => a.d - b.d)
    .map(({ t }) => t);
}
