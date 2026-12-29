'use client';
// Tap a building's corners in order to draw its outline. Undo takes back the last one.
import { useEffect, useRef } from 'react';
import { type GeoJSONSource, Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { NEIGHBORHOOD_VIEW } from '@/lib/geo/neighborhood';
import { MAP_STYLE, MAP_WORKER_URL } from '@/lib/ui/map';

type Corner = [number, number];
const shape = (c: Corner[]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: c.length > 2 ? [...c, c[0]] : c } });

export function OutlineMap({ value, onCorner, className }: { value: Corner[]; onCorner: (c: Corner) => void; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const dots = useRef<Marker[]>([]);
  const latest = useRef({ value, onCorner });
  useEffect(() => { latest.current = { value, onCorner }; }, [value, onCorner]);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(MAP_WORKER_URL);
    const at = latest.current.value[0];
    const m = new MapLibreMap({ container: el.current, style: MAP_STYLE, center: at ?? NEIGHBORHOOD_VIEW.center, zoom: at ? 18 : NEIGHBORHOOD_VIEW.zoom, attributionControl: { compact: true }, dragRotate: false });
    map.current = m;
    m.on('load', () => {
      m.addSource('outline', { type: 'geojson', data: shape(latest.current.value) });
      m.addLayer({ id: 'outline', type: 'line', source: 'outline', paint: { 'line-color': '#0A0A0A', 'line-width': 3 } });
    });
    m.on('click', (e) => latest.current.onCorner([e.lngLat.lng, e.lngLat.lat]));
    return () => { dots.current = []; m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    dots.current.forEach((d) => d.remove());
    dots.current = value.map((c) => {
      const dot = document.createElement('div');
      dot.className = 'size-4 rounded-full border-2 border-card bg-ink';
      return new Marker({ element: dot }).setLngLat(c).addTo(m);
    });
    (m.getSource('outline') as GeoJSONSource | undefined)?.setData(shape(value));
  }, [value]);

  return <div className={className}><div ref={el} className="h-full w-full" role="region" aria-label="Map. Tap each corner of the building in order." /></div>;
}
