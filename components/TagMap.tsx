'use client';
import { useEffect, useRef } from 'react';
import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Dropoff, PublicTag, Zone } from '@/lib/data/types';
import { WILLIAMSBURG_VIEW } from '@/lib/geo/williamsburg';
import { TOKENS } from '@/lib/ui/tokens';
import { MAP_STYLE, MAP_WORKER_URL, TAG_COLOR, TAG_RING_KINDS, TAG_STROKE_COLOR, TAG_STROKE_WIDTH, dropoffIcon, prefersReducedMotion, tagFeatureCollection } from '@/lib/ui/map';


type Props = { tags: PublicTag[]; dropoffs: Dropoff[]; zones?: Zone[]; now: string; className?: string };

const tagFeatures = tagFeatureCollection;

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
    setWorkerUrl(MAP_WORKER_URL);
    const m = new MapLibreMap({ container: el.current, style: MAP_STYLE, center: WILLIAMSBURG_VIEW.center, zoom: WILLIAMSBURG_VIEW.zoom, attributionControl: { compact: true } });
    map.current = m;
    let frame = 0;
    m.on('load', () => {
      const { tags: t, dropoffs: d, zones: z, now: n } = latest.current;
      m.addSource('zones', { type: 'geojson', data: zoneFeatures(z) });
      m.addSource('tags', { type: 'geojson', data: tagFeatures(t, n) });
      m.addSource('dropoffs', { type: 'geojson', data: dropoffFeatures(d) });
      m.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': TOKENS.ink, 'line-opacity': 0.25, 'line-width': 1, 'line-dasharray': [3, 3] } });
      const color = TAG_COLOR;
      m.addLayer({ id: 'tags-pulse', type: 'circle', source: 'tags', filter: ['!=', ['get', 'kind'], 'cleaned'], paint: { 'circle-radius': ['get', 'radius'], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': color, 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.5 } });
      m.addLayer({ id: 'tags', type: 'circle', source: 'tags', paint: { 'circle-radius': ['get', 'radius'], 'circle-color': color, 'circle-opacity': ['get', 'opacity'], 'circle-stroke-color': TAG_STROKE_COLOR, 'circle-stroke-width': TAG_STROKE_WIDTH, 'circle-stroke-opacity': ['get', 'opacity'] } });
      // Shape, not just colour: overdue and crew-assigned tags get a hollow centre, so they read as rings.
      m.addLayer({ id: 'tags-overdue-core', type: 'circle', source: 'tags', filter: ['in', ['get', 'kind'], ['literal', TAG_RING_KINDS]], paint: { 'circle-radius': ['*', ['get', 'radius'], 0.45], 'circle-color': TOKENS.ground } });
      // Drop-offs are squares, filled when full (design rule).
      m.addImage('drop-available', dropoffIcon('available'), { pixelRatio: 2 });
      m.addImage('drop-full', dropoffIcon('full'), { pixelRatio: 2 });
      m.addImage('drop-out', dropoffIcon('out_of_service'), { pixelRatio: 2 });
      m.addLayer({ id: 'dropoffs', type: 'symbol', source: 'dropoffs', layout: {
        'icon-image': ['match', ['get', 'status'], 'full', 'drop-full', 'out_of_service', 'drop-out', 'drop-available'] as unknown as string, 'icon-allow-overlap': true,
      } });
      ready.current = true;
      // Gentle pulse on active tags: one ring, 2.4 s cycle. Off for people who ask for reduced motion.
      if (prefersReducedMotion()) { m.setLayoutProperty('tags-pulse', 'visibility', 'none'); return; }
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
