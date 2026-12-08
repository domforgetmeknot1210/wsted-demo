'use client';
// H3 cells as a MapLibre fill layer. Cell outlines come from h3-js; values come from store.heatmap().
import { useEffect, useRef } from 'react';
import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { cellToBoundary } from 'h3-js';
import type { HeatCell } from '@/lib/data/DataStore';
import type { Zone } from '@/lib/data/types';
import { WILLIAMSBURG_VIEW } from '@/lib/geo/williamsburg';
import { TOKENS } from '@/lib/ui/tokens';
import { heatOpacity, heatRange } from './helpers';

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';

type Props = { cells: HeatCell[]; zones?: Zone[]; label: string; onPick?: (cell: HeatCell | null) => void; className?: string };

function cellFeatures(cells: HeatCell[]) {
  const { min, max } = heatRange(cells.map((c) => c.value));
  return {
    type: 'FeatureCollection' as const,
    features: cells.map((c) => ({
      type: 'Feature' as const,
      properties: { h3: c.h3, value: c.value, o: heatOpacity(c.value, min, max) },
      geometry: { type: 'Polygon' as const, coordinates: [cellToBoundary(c.h3, true)] },
    })),
  };
}

const zoneFeatures = (zones: Zone[]) => ({
  type: 'FeatureCollection' as const,
  features: zones.map((z) => ({ type: 'Feature' as const, properties: { name: z.name }, geometry: { type: 'Polygon' as const, coordinates: [z.polygon] } })),
});

export function HeatMap({ cells, zones = [], label, onPick, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const ready = useRef(false);
  const latest = useRef({ cells, zones, onPick });
  useEffect(() => { latest.current = { cells, zones, onPick }; }, [cells, zones, onPick]);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(WORKER_URL);
    const m = new MapLibreMap({ container: el.current, style: STYLE, center: WILLIAMSBURG_VIEW.center, zoom: WILLIAMSBURG_VIEW.zoom, attributionControl: { compact: true } });
    map.current = m;
    m.on('load', () => {
      m.addSource('zones', { type: 'geojson', data: zoneFeatures(latest.current.zones) });
      m.addSource('cells', { type: 'geojson', data: cellFeatures(latest.current.cells) });
      m.addLayer({ id: 'cells-fill', type: 'fill', source: 'cells', paint: { 'fill-color': TOKENS.blue, 'fill-opacity': ['get', 'o'] as unknown as number } });
      m.addLayer({ id: 'cells-line', type: 'line', source: 'cells', paint: { 'line-color': TOKENS.card, 'line-width': 1.5 } });
      m.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': TOKENS.ink, 'line-opacity': 0.3, 'line-width': 1, 'line-dasharray': [3, 3] } });
      ready.current = true;
      m.on('mouseenter', 'cells-fill', () => { m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', 'cells-fill', () => { m.getCanvas().style.cursor = ''; });
      m.on('click', (e) => {
        const f = m.queryRenderedFeatures(e.point, { layers: ['cells-fill'] })[0];
        latest.current.onPick?.(f ? { h3: String(f.properties.h3), value: Number(f.properties.value) } : null);
      });
    });
    return () => { ready.current = false; m.remove(); };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    (m.getSource('cells') as GeoJSONSource | undefined)?.setData(cellFeatures(cells));
    (m.getSource('zones') as GeoJSONSource | undefined)?.setData(zoneFeatures(zones));
  }, [cells, zones]);

  return (
    <div className={className}>
      <div ref={el} className="h-full w-full" role="region" aria-label={label} />
    </div>
  );
}
