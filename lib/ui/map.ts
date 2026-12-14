// MapLibre setup shared by every map in the app, so the maps cannot drift apart.
import type { PublicTag } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { TOKENS } from '@/lib/ui/tokens';

/** Open basemap, no key. Light style to sit under the studio palette. */
export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';

/** Served from public/ (scripts/copy-maplibre-worker.mjs); the bundler does not emit MapLibre's worker. */
export const MAP_WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';

export type TagKind = 'new' | 'aging' | 'assigned' | 'overdue' | 'cleaned';

/** How a tag draws: kind, radius growing with age up to the overdue threshold, and a 24 h fade once cleaned. */
export function tagLook(t: Pick<PublicTag, 'status' | 'createdAt' | 'cleanedAt'>, now: string) {
  const ageMin = Math.max(0, (Date.parse(now) - Date.parse(t.createdAt)) / 60_000);
  const kind: TagKind =
    t.status === 'cleaned' ? 'cleaned'
    : t.status === 'overdue' ? 'overdue'
    : t.status === 'assigned' || t.status === 'on_site' ? 'assigned'
    : ageMin > RULES.agingMinutes ? 'aging' : 'new';
  const growth = Math.min(ageMin, RULES.overdueMinutes) / RULES.overdueMinutes; // 0 to 1
  const radius = kind === 'cleaned' ? 4 : 5 + growth * 6.5;
  const sinceClean = t.cleanedAt ? Math.max(0, (Date.parse(now) - Date.parse(t.cleanedAt)) / 60_000) : 0;
  const opacity = kind === 'cleaned' ? Math.max(0.15, 1 - sinceClean / RULES.cleanedFadeMinutes) : 1;
  return { kind, radius, opacity };
}

/** MapLibre paint expression: colour by kind. Assigned is yellow like aging but drawn with a ring (see TAG_RING_KINDS). */
export const TAG_COLOR = ['match', ['get', 'kind'], 'overdue', TOKENS.overdue, 'aging', TOKENS.markAging, 'assigned', TOKENS.markAging, 'cleaned', TOKENS.cleaned, TOKENS.ink] as unknown as string;

/**
 * Outline by kind: crew-assigned tags get a thick ink outline and aging tags a thin one (yellow alone is too faint on the light map), so on the map they differ from overdue
 * (orange ring, light outline) by outline as well as colour.
 */
export const TAG_STROKE_COLOR = ['match', ['get', 'kind'], 'assigned', TOKENS.ink, 'aging', TOKENS.ink, TOKENS.ground] as unknown as string;
export const TAG_STROKE_WIDTH = ['match', ['get', 'kind'], 'assigned', 3, 2] as unknown as number;

/** Kinds drawn with a hollow centre, so they differ by shape as well as colour. */
export const TAG_RING_KINDS: TagKind[] = ['overdue', 'assigned'];

export function tagFeatureCollection(tags: Pick<PublicTag, 'id' | 'point' | 'status' | 'createdAt' | 'cleanedAt'>[], now: string) {
  return {
    type: 'FeatureCollection' as const,
    features: tags.map((t) => ({
      type: 'Feature' as const,
      properties: { id: t.id, ...tagLook(t, now) },
      geometry: { type: 'Point' as const, coordinates: [t.point.lng, t.point.lat] },
    })),
  };
}

/** Square drop-off icon as ImageData: outline when available, filled when full, crossed when out of service. */
export function dropoffIcon(state: 'available' | 'full' | 'out_of_service'): ImageData {
  const c = document.createElement('canvas'); c.width = c.height = 40;
  const g = c.getContext('2d')!;
  const crossed = state === 'out_of_service';
  g.fillStyle = state === 'full' ? TOKENS.ink : TOKENS.ground; g.strokeStyle = crossed ? TOKENS.quiet : TOKENS.ink; g.lineWidth = 5;
  g.beginPath(); g.roundRect(4, 4, 32, 32, 6); g.fill(); g.stroke();
  if (crossed) { g.beginPath(); g.moveTo(11, 11); g.lineTo(29, 29); g.moveTo(29, 11); g.lineTo(11, 29); g.stroke(); }
  return g.getImageData(0, 0, 40, 40);
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
