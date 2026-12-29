// What an admin may write about a building, and which spots stay off the public map (pure). Phones send JSON, so every
// value is checked here before it is stored.
import type { Building, BuildingInput, Tag } from '@/lib/data/types';
import { RULES } from './config';
import { cleanBuildingName } from './labels';

/** Trimmed text, '' to clear it, or null when it can't be used. Notes keep their line breaks. */
function cleanText(v: unknown, max: number, lines = false): string | null {
  if (typeof v !== 'string') return null;
  const text = (lines ? v.replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n') : v.replace(/\s+/g, ' ')).trim();
  return text.length <= max ? text : null;
}

const isCorner = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n))
  && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90;

/** The corners in order, [lng, lat], [] to clear it, or null when they don't make a shape. */
export function cleanOutline(v: unknown): [number, number][] | null {
  if (!Array.isArray(v) || !v.every(isCorner)) return null;
  if (!v.length) return [];
  return v.length >= 3 && v.length <= RULES.outlineMaxCorners ? v.map(([lng, lat]) => [lng, lat]) : null;
}

/** The building with the changes in it. A field left out stays as it was; an empty one is taken off. Null when a value can't be used. */
export function editBuilding(before: Building | undefined, input: BuildingInput, id: string): Building | null {
  const name = input.name === undefined && before ? before.name : cleanBuildingName(input.name);
  if (!name) return null;
  const next: Building = { ...before, id, name };
  for (const key of ['address', 'contact', 'notes'] as const) {
    if (input[key] === undefined) continue;
    const text = cleanText(input[key], key === 'address' ? RULES.buildingAddressMaxLength : RULES.buildingNotesMaxLength, key !== 'address');
    if (text === null) return null;
    if (text) next[key] = text; else delete next[key];
  }
  if (input.outline !== undefined) {
    const outline = cleanOutline(input.outline);
    if (!outline) return null;
    if (outline.length) next.outline = outline; else delete next.outline;
  }
  if (input.onPublicMap !== undefined) { if (input.onPublicMap === true) next.onPublicMap = true; else delete next.onPublicMap; }
  return next;
}

/** A client's spots stay off everyone else's map until an admin turns that building on. A building nobody knows counts as off. */
export function hiddenFromPublic(tag: Pick<Tag, 'buildingId'>, buildings: Building[]): boolean {
  return tag.buildingId !== undefined && buildings.find((b) => b.id === tag.buildingId)?.onPublicMap !== true;
}
