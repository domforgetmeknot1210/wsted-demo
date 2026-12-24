// What the server keeps from a report. Phones send JSON, and a changed phone can send anything, so only known fields
// with valid values get through.
import type { Point, TagSize, TagSurface } from '@/lib/data/types';
import { SIZES } from './spots';

export const SURFACES: TagSurface[] = ['sidewalk', 'tree_pit', 'grass', 'curb'];

/** The tag id for a phone's own report id, so the same report sent twice is one tag. Null when it is not a UUID. */
export const requestedTagId = (requestId: unknown): string | null =>
  typeof requestId === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ? `tag_${requestId.toLowerCase()}` : null;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** The place and the phone's own accuracy, and nothing else. Null when it is not a place on Earth. */
export function cleanPoint(p: unknown): Point | null {
  const { lat, lng, accuracyM } = (p ?? {}) as Record<string, unknown>;
  if (!isNumber(lat) || !isNumber(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return isNumber(accuracyM) && accuracyM >= 0 ? { lat, lng, accuracyM } : { lat, lng };
}

/** Size and surface are optional, so a value that is not one of the choices is left out. */
export function cleanDetails(input: { size?: unknown; surface?: unknown }): { size?: TagSize; surface?: TagSurface } {
  const size = SIZES.find((s) => s === input.size);
  const surface = SURFACES.find((s) => s === input.surface);
  return { ...(size ? { size } : {}), ...(surface ? { surface } : {}) };
}
