'use client';
// Admin live map, based on TagMap: full tags, click to select, shift-drag to box select.
import { useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Dropoff, Tag, Zone } from '@/lib/data/types';
import { WILLIAMSBURG_VIEW } from '@/lib/geo/williamsburg';
import { RULES } from '@/lib/rules/config';
import { TOKENS } from '@/lib/ui/tokens';
import { boundsFromCorners, isBox, isDispatchable, normalizeRect, tagsInBounds, type PxPoint, type Rect } from './helpers';

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';

export type SelectMode = 'toggle' | 'add';
type Props = {
  tags: Tag[];
  dropoffs: Dropoff[];
  zones?: Zone[];
  now: string;
  selected: string[];
  /** Click on one tag toggles it; a box adds every dispatchable tag inside. */
  onSelect: (ids: string[], mode: SelectMode) => void;
  className?: string;
};

function tagFeatures(tags: Tag[], now: string, selected: Set<string>) {
  return {
    type: 'FeatureCollection' as const,
    features: tags.map((t) => {
      const ageMin = (Date.parse(now) - Date.parse(t.createdAt)) / 60_000;
      const kind = t.status === 'cleaned' ? 'cleaned' : t.status === 'overdue' ? 'overdue' : ageMin > RULES.agingMinutes || t.status !== 'open' ? 'aging' : 'new';
      const radius = kind === 'cleaned' ? 3.5 : 5 + Math.min(ageMin / 60, 6) * 1.1;
      return {
        type: 'Feature' as const,
        properties: { id: t.id, kind, radius, selected: selected.has(t.id), pickable: isDispatchable(t) },
        geometry: { type: 'Point' as const, coordinates: [t.point.lng, t.point.lat] },
      };
    }),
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

export function AdminMap({ tags, dropoffs, zones = [], now, selected, onSelect, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const ready = useRef(false);
  const latest = useRef({ tags, dropoffs, zones, now, selected, onSelect });
  useEffect(() => { latest.current = { tags, dropoffs, zones, now, selected, onSelect }; }, [tags, dropoffs, zones, now, selected, onSelect]);
  const [box, setBox] = useState<Rect | null>(null);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(WORKER_URL);
    const m = new MapLibreMap({ container: el.current, style: STYLE, center: WILLIAMSBURG_VIEW.center, zoom: WILLIAMSBURG_VIEW.zoom, attributionControl: { compact: true } });
    map.current = m;
    m.boxZoom.disable(); // shift-drag selects tags here instead of zooming
    let frame = 0;

    m.on('load', () => {
      const { tags: t, dropoffs: d, zones: z, now: n, selected: s } = latest.current;
      m.addSource('zones', { type: 'geojson', data: zoneFeatures(z) });
      m.addSource('tags', { type: 'geojson', data: tagFeatures(t, n, new Set(s)) });
      m.addSource('dropoffs', { type: 'geojson', data: dropoffFeatures(d) });
      m.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': TOKENS.ink, 'line-opacity': 0.25, 'line-width': 1, 'line-dasharray': [3, 3] } });
      const color = ['match', ['get', 'kind'], 'overdue', TOKENS.overdue, 'aging', TOKENS.blue, 'cleaned', TOKENS.cleaned, TOKENS.ink] as unknown as string;
      m.addLayer({ id: 'tags-pulse', type: 'circle', source: 'tags', filter: ['!=', ['get', 'kind'], 'cleaned'], paint: { 'circle-radius': ['get', 'radius'], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': color, 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.5 } });
      m.addLayer({ id: 'tags', type: 'circle', source: 'tags', paint: { 'circle-radius': ['get', 'radius'], 'circle-color': color, 'circle-stroke-color': TOKENS.ground, 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'tags-overdue-core', type: 'circle', source: 'tags', filter: ['==', ['get', 'kind'], 'overdue'], paint: { 'circle-radius': ['*', ['get', 'radius'], 0.45], 'circle-color': TOKENS.ground } });
      // Selected tags get a thick blue ring: a shape change, not only a colour change.
      m.addLayer({ id: 'tags-selected', type: 'circle', source: 'tags', filter: ['==', ['get', 'selected'], true], paint: { 'circle-radius': ['+', ['get', 'radius'], 6], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': TOKENS.blue, 'circle-stroke-width': 3 } });
      const square = (filled: boolean, crossed = false) => {
        const c = document.createElement('canvas'); c.width = c.height = 40;
        const g = c.getContext('2d')!;
        g.fillStyle = filled ? TOKENS.ink : TOKENS.ground; g.strokeStyle = crossed ? TOKENS.quiet : TOKENS.ink; g.lineWidth = 5;
        g.beginPath(); g.roundRect(4, 4, 32, 32, 6); g.fill(); g.stroke();
        if (crossed) { g.beginPath(); g.moveTo(11, 11); g.lineTo(29, 29); g.moveTo(29, 11); g.lineTo(11, 29); g.stroke(); }
        return g.getImageData(0, 0, 40, 40);
      };
      m.addImage('drop-available', square(false), { pixelRatio: 2 });
      m.addImage('drop-full', square(true), { pixelRatio: 2 });
      m.addImage('drop-out', square(false, true), { pixelRatio: 2 });
      m.addLayer({ id: 'dropoffs', type: 'symbol', source: 'dropoffs', layout: {
        'icon-image': ['match', ['get', 'status'], 'full', 'drop-full', 'out_of_service', 'drop-out', 'drop-available'] as unknown as string, 'icon-allow-overlap': true,
      } });
      ready.current = true;

      m.on('mouseenter', 'tags', () => { m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', 'tags', () => { m.getCanvas().style.cursor = ''; });
      m.on('click', 'tags', (e) => {
        if (e.originalEvent.shiftKey) return;
        const f = e.features?.find((x) => x.properties?.pickable);
        if (f) latest.current.onSelect([String(f.properties.id)], 'toggle');
      });

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { m.setLayoutProperty('tags-pulse', 'visibility', 'none'); return; }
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
    (m.getSource('tags') as GeoJSONSource | undefined)?.setData(tagFeatures(tags, now, new Set(selected)));
    (m.getSource('dropoffs') as GeoJSONSource | undefined)?.setData(dropoffFeatures(dropoffs));
    (m.getSource('zones') as GeoJSONSource | undefined)?.setData(zoneFeatures(zones));
  }, [tags, dropoffs, zones, now, selected]);

  // MapLibre sets position: relative on its container, so positioning goes on this wrapper.
  return (
    <div className={className}>
      <div ref={el} className="h-full w-full" role="region" aria-label="Map of Williamsburg with tags and drop-offs. Click a tag to select it, or shift-drag to select several." />
      {box && (
        <span
          aria-hidden
          className="pointer-events-none absolute rounded-lg border-2 border-dashed border-blue bg-wash/60"
          style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
        />
      )}
    </div>
  );
}
