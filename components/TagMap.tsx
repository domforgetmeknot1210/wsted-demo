'use client';
import { useEffect, useRef } from 'react';
import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Dropoff, PublicTag, Zone } from '@/lib/data/types';
import { WILLIAMSBURG_VIEW } from '@/lib/geo/williamsburg';
import { RULES } from '@/lib/rules/config';
import { TOKENS } from '@/lib/ui/tokens';

// Open basemap, no key. Light style to sit under the studio palette.
const STYLE = 'https://tiles.openfreemap.org/styles/positron';
// Served from public/ (scripts/copy-maplibre-worker.mjs); the bundler does not emit MapLibre's worker.
const WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';


type Props = { tags: PublicTag[]; dropoffs: Dropoff[]; zones?: Zone[]; now: string; className?: string };

function tagFeatures(tags: PublicTag[], now: string) {
  return {
    type: 'FeatureCollection' as const,
    features: tags.map((t) => {
      const ageMin = (Date.parse(now) - Date.parse(t.createdAt)) / 60_000;
      const kind = t.status === 'cleaned' ? 'cleaned' : t.status === 'overdue' ? 'overdue' : ageMin > RULES.agingMinutes || t.status !== 'open' ? 'aging' : 'new';
      const radius = kind === 'cleaned' ? 3.5 : 5 + Math.min(ageMin / 60, 6) * 1.1;
      return { type: 'Feature' as const, properties: { id: t.id, kind, radius }, geometry: { type: 'Point' as const, coordinates: [t.point.lng, t.point.lat] } };
    }),
  };
}

function dropoffFeatures(dropoffs: Dropoff[]) {
  return {
    type: 'FeatureCollection' as const,
    features: dropoffs.map((d) => ({ type: 'Feature' as const, properties: { id: d.id, status: d.status, name: d.name }, geometry: { type: 'Point' as const, coordinates: [d.point.lng, d.point.lat] } })),
  };
}

function zoneFeatures(zones: Zone[]) {
  return {
    type: 'FeatureCollection' as const,
    features: zones.map((z) => ({ type: 'Feature' as const, properties: { name: z.name }, geometry: { type: 'Polygon' as const, coordinates: [z.polygon] } })),
  };
}

export function TagMap({ tags, dropoffs, zones = [], now, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const ready = useRef(false);
  const latest = useRef({ tags, dropoffs, zones, now });
  useEffect(() => { latest.current = { tags, dropoffs, zones, now }; }, [tags, dropoffs, zones, now]);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(WORKER_URL);
    const m = new MapLibreMap({ container: el.current, style: STYLE, center: WILLIAMSBURG_VIEW.center, zoom: WILLIAMSBURG_VIEW.zoom, attributionControl: { compact: true } });
    map.current = m;
    let frame = 0;
    m.on('load', () => {
      const { tags: t, dropoffs: d, zones: z, now: n } = latest.current;
      m.addSource('zones', { type: 'geojson', data: zoneFeatures(z) });
      m.addSource('tags', { type: 'geojson', data: tagFeatures(t, n) });
      m.addSource('dropoffs', { type: 'geojson', data: dropoffFeatures(d) });
      m.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': TOKENS.ink, 'line-opacity': 0.25, 'line-width': 1, 'line-dasharray': [3, 3] } });
      const color = ['match', ['get', 'kind'], 'overdue', TOKENS.overdue, 'aging', TOKENS.blue, 'cleaned', TOKENS.cleaned, TOKENS.ink] as unknown as string;
      m.addLayer({ id: 'tags-pulse', type: 'circle', source: 'tags', filter: ['!=', ['get', 'kind'], 'cleaned'], paint: { 'circle-radius': ['get', 'radius'], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': color, 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.5 } });
      m.addLayer({ id: 'tags', type: 'circle', source: 'tags', paint: { 'circle-radius': ['get', 'radius'], 'circle-color': color, 'circle-stroke-color': TOKENS.ground, 'circle-stroke-width': 2 } });
      // Shape, not just colour: overdue tags get a hollow centre, so they read as rings.
      m.addLayer({ id: 'tags-overdue-core', type: 'circle', source: 'tags', filter: ['==', ['get', 'kind'], 'overdue'], paint: { 'circle-radius': ['*', ['get', 'radius'], 0.45], 'circle-color': TOKENS.ground } });
      // Drop-offs are squares, filled when full (design rule).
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
      // Gentle pulse on active tags: one ring, 2.4 s cycle. Off for people who ask for reduced motion.
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { m.setLayoutProperty('tags-pulse', 'visibility', 'none'); return; }
      let last = 0;
      const tick = (ms: number) => {
        frame = requestAnimationFrame(tick);
        if (ms - last < 50) return; // about 20 updates a second is plenty for a slow pulse
        last = ms;
        const q = (ms % 2400) / 2400;
        if (m.getLayer('tags-pulse')) {
          m.setPaintProperty('tags-pulse', 'circle-radius', ['+', ['get', 'radius'], 2 + q * 10]);
          m.setPaintProperty('tags-pulse', 'circle-stroke-opacity', 0.55 * (1 - q));
        }
      };
      frame = requestAnimationFrame(tick);
    });
    return () => { cancelAnimationFrame(frame); ready.current = false; m.remove(); };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    (m.getSource('tags') as GeoJSONSource | undefined)?.setData(tagFeatures(tags, now));
    (m.getSource('dropoffs') as GeoJSONSource | undefined)?.setData(dropoffFeatures(dropoffs));
    (m.getSource('zones') as GeoJSONSource | undefined)?.setData(zoneFeatures(zones));
  }, [tags, dropoffs, zones, now]);

  // MapLibre sets position: relative on its container, so the caller's positioning goes on a wrapper.
  return (
    <div className={className}>
      <div ref={el} className="h-full w-full" role="region" aria-label="Map of Williamsburg with tags and drop-offs" />
    </div>
  );
}
