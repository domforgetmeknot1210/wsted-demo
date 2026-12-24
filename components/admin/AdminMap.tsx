'use client';
// Admin live map, based on TagMap: full tags, click to select, shift-drag to box select.
import { useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Dropoff, Point, Tag, Zone } from '@/lib/data/types';
import { NEIGHBORHOOD_VIEW } from '@/lib/geo/neighborhood';
import { MAP_STYLE, MAP_WORKER_URL, TAG_COLOR, TAG_RING_KINDS, dropoffIcon, prefersReducedMotion, tagFeatureCollection, TAG_STROKE_COLOR, TAG_STROKE_WIDTH } from '@/lib/ui/map';
import { isTest } from '@/lib/rules/spots';
import { MARK_RADIUS, SPOT_MARKS, markIcon, spotMark } from '@/lib/ui/spots';
import { TOKENS } from '@/lib/ui/tokens';
import { boundsFromCorners, isBox, isDispatchable, normalizeRect, tagsInBounds, type PxPoint, type Rect } from './helpers';

export type SelectMode = 'toggle' | 'add';
type Props = {
  tags: Tag[];
  dropoffs: Dropoff[];
  zones?: Zone[];
  now: string;
  selected: string[];
  /** Click on one tag toggles it; a box adds every dispatchable tag inside. */
  onSelect: (ids: string[], mode: SelectMode) => void;
  /** The map moves here when it changes. */
  focus?: Point;
  /** Draw each spot by the admin's ratings, as on the resident map, instead of by its age. Set once, when the map opens. */
  byRating?: boolean;
  /** Pixels at the left that a panel covers, so the middle of the map is the middle of what shows. */
  coveredLeft?: number;
  className?: string;
};

/** The same marks as on the resident map. */
function ratingLook(t: Tag) {
  const kind = spotMark({ ...t, steerClear: t.cleaning === 'hard', test: isTest(t) });
  return { kind, radius: MARK_RADIUS[kind], opacity: 1 };
}

/** The shared tag look (kind, age radius, 24 h fade) plus what only the admin map needs. */
function tagFeatures(tags: Tag[], now: string, selected: Set<string>, byRating: boolean) {
  const base = tagFeatureCollection(tags, now);
  return {
    ...base,
    features: base.features.map((f, i) => ({ ...f, properties: { ...f.properties, ...(byRating ? ratingLook(tags[i]) : {}), selected: selected.has(tags[i].id), pickable: isDispatchable(tags[i]) } })),
  };
}

const dropoffFeatures = (dropoffs: Dropoff[]) => ({
  type: 'FeatureCollection' as const,
  features: dropoffs.map((d) => ({ type: 'Feature' as const, properties: { id: d.id, status: d.status, name: d.name }, geometry: { type: 'Point' as const, coordinates: [d.point.lng, d.point.lat] } })),
});

const zoneFeatures = (zones: Zone[]) => ({
  type: 'FeatureCollection' as const,
  features: zones.map((z) => ({ type: 'Feature' as const, properties: { name: z.name }, geometry: { type: 'Polygon' as const, coordinates: [z.polygon] } })),
});

export function AdminMap({ tags, dropoffs, zones = [], now, selected, onSelect, focus, byRating = false, coveredLeft = 0, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const ready = useRef(false);
  const latest = useRef({ tags, dropoffs, zones, now, selected, onSelect, byRating });
  useEffect(() => { latest.current = { tags, dropoffs, zones, now, selected, onSelect, byRating }; }, [tags, dropoffs, zones, now, selected, onSelect, byRating]);
  const [box, setBox] = useState<Rect | null>(null);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(MAP_WORKER_URL);
    const m = new MapLibreMap({ container: el.current, style: MAP_STYLE, ...NEIGHBORHOOD_VIEW, attributionControl: { compact: true } });
    map.current = m;
    m.boxZoom.disable(); // shift-drag selects tags here instead of zooming
    let frame = 0;

    m.on('load', () => {
      const { tags: t, dropoffs: d, zones: z, now: n, selected: s } = latest.current;
      m.addSource('zones', { type: 'geojson', data: zoneFeatures(z) });
      m.addSource('tags', { type: 'geojson', data: tagFeatures(t, n, new Set(s), latest.current.byRating) });
      m.addSource('dropoffs', { type: 'geojson', data: dropoffFeatures(d) });
      m.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': TOKENS.ink, 'line-opacity': 0.25, 'line-width': 1, 'line-dasharray': [3, 3] } });
      const pick = (id: string) => latest.current.onSelect([id], 'toggle');
      m.on('mouseenter', 'tags', () => { m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', 'tags', () => { m.getCanvas().style.cursor = ''; });
      m.on('click', 'tags', (e) => {
        if (e.originalEvent.shiftKey) return;
        const f = e.features?.find((x) => x.properties?.pickable);
        if (f) pick(String(f.properties.id));
      });
      if (latest.current.byRating) {
        for (const mark of SPOT_MARKS) m.addImage(mark, markIcon(mark), { pixelRatio: 2 });
        m.addLayer({ id: 'tags-selected', type: 'circle', source: 'tags', filter: ['==', ['get', 'selected'], true], paint: { 'circle-radius': ['+', ['get', 'radius'], 8], 'circle-color': TOKENS.card, 'circle-opacity': 0.85, 'circle-stroke-color': TOKENS.ink, 'circle-stroke-width': 2 } });
        m.addLayer({ id: 'tags', type: 'symbol', source: 'tags', layout: { 'icon-image': ['get', 'kind'] as unknown as string, 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
        ready.current = true;
        return;
      }
      const color = TAG_COLOR;
      m.addLayer({ id: 'tags-pulse', type: 'circle', source: 'tags', filter: ['!=', ['get', 'kind'], 'cleaned'], paint: { 'circle-radius': ['get', 'radius'], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': color, 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.5 } });
      m.addLayer({ id: 'tags', type: 'circle', source: 'tags', paint: { 'circle-radius': ['get', 'radius'], 'circle-color': color, 'circle-opacity': ['get', 'opacity'], 'circle-stroke-color': TAG_STROKE_COLOR, 'circle-stroke-width': TAG_STROKE_WIDTH, 'circle-stroke-opacity': ['get', 'opacity'] } });
      // Shape, not just colour: overdue and crew-assigned tags get a hollow centre.
      m.addLayer({ id: 'tags-ring-core', type: 'circle', source: 'tags', filter: ['in', ['get', 'kind'], ['literal', TAG_RING_KINDS]], paint: { 'circle-radius': ['*', ['get', 'radius'], 0.45], 'circle-color': TOKENS.ground } });
      // Selected tags get a thick ink ring: a shape change, not only a colour change.
      m.addLayer({ id: 'tags-selected', type: 'circle', source: 'tags', filter: ['==', ['get', 'selected'], true], paint: { 'circle-radius': ['+', ['get', 'radius'], 6], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': TOKENS.ink, 'circle-stroke-width': 3 } });
      m.addImage('drop-available', dropoffIcon('available'), { pixelRatio: 2 });
      m.addImage('drop-full', dropoffIcon('full'), { pixelRatio: 2 });
      m.addImage('drop-out', dropoffIcon('out_of_service'), { pixelRatio: 2 });
      m.addLayer({ id: 'dropoffs', type: 'symbol', source: 'dropoffs', layout: {
        'icon-image': ['match', ['get', 'status'], 'full', 'drop-full', 'out_of_service', 'drop-out', 'drop-available'] as unknown as string, 'icon-allow-overlap': true,
      } });
      ready.current = true;

      if (prefersReducedMotion()) { m.setLayoutProperty('tags-pulse', 'visibility', 'none'); return; }
      let last = 0;
      const tick = (ms: number) => {
        frame = requestAnimationFrame(tick);
        if (ms - last < 50) return;
        last = ms;
        const q = (ms % 2400) / 2400;
        if (m.getLayer('tags-pulse')) {
          m.setPaintProperty('tags-pulse', 'circle-radius', ['+', ['get', 'radius'], 2 + q * 10]);
          m.setPaintProperty('tags-pulse', 'circle-stroke-opacity', 0.55 * (1 - q));
        }
      };
      frame = requestAnimationFrame(tick);
    });

    // Shift-drag box select. Captured before MapLibre sees the event, so the map does not pan.
    const surface = m.getCanvasContainer();
    let start: PxPoint | null = null;
    const pos = (e: MouseEvent): PxPoint => {
      const r = surface.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onMove = (e: MouseEvent) => { if (start) setBox(normalizeRect(start, pos(e))); };
    const onUp = (e: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (!start) return;
      const rect = normalizeRect(start, pos(e));
      start = null;
      setBox(null);
      m.dragPan.enable();
      if (!isBox(rect)) return;
      const a = m.unproject([rect.x, rect.y]);
      const b = m.unproject([rect.x + rect.w, rect.y + rect.h]);
      const ids = tagsInBounds(latest.current.tags.filter(isDispatchable), boundsFromCorners(a, b));
      if (ids.length) latest.current.onSelect(ids, 'add');
    };
    const onDown = (e: MouseEvent) => {
      if (!e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      m.dragPan.disable();
      start = pos(e);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };
    surface.addEventListener('mousedown', onDown, true);

    return () => {
      cancelAnimationFrame(frame);
      ready.current = false;
      surface.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      m.remove();
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    (m.getSource('tags') as GeoJSONSource | undefined)?.setData(tagFeatures(tags, now, new Set(selected), byRating));
    (m.getSource('dropoffs') as GeoJSONSource | undefined)?.setData(dropoffFeatures(dropoffs));
    (m.getSource('zones') as GeoJSONSource | undefined)?.setData(zoneFeatures(zones));
  }, [tags, dropoffs, zones, now, selected, byRating]);

  useEffect(() => { map.current?.setPadding({ top: 0, bottom: 0, right: 0, left: coveredLeft }); }, [coveredLeft]);

  const lat = focus?.lat, lng = focus?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    const m = map.current;
    m?.easeTo({ center: [lng, lat], zoom: Math.max(m.getZoom(), 15), duration: prefersReducedMotion() ? 0 : 400 });
  }, [lat, lng]);

  // MapLibre sets position: relative on its container, so positioning goes on this wrapper.
  return (
    <div className={className}>
      <div ref={el} className="h-full w-full" role="region" aria-label={byRating ? 'Map of logged waste. Tap a mark to pick its spot.' : 'Map of Williamsburg and Greenpoint with tags and drop-offs. Click a tag to select it, or shift-drag to select several.'} />
      {box && (
        <span
          aria-hidden
          className="pointer-events-none absolute rounded-lg border-2 border-dashed border-ink bg-wash/60"
          style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
        />
      )}
    </div>
  );
}
