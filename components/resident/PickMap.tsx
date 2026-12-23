'use client';
import { useEffect, useRef } from 'react';
import { Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Point } from '@/lib/data/types';
import { NEIGHBORHOOD_VIEW } from '@/lib/geo/neighborhood';
import { MAP_STYLE, MAP_WORKER_URL } from '@/lib/ui/map';


/**
 * A small map for dropping a pin when GPS is off or slow (R1). Tap to place; tap again to move it.
 * `start` is only where the map opens, such as the last place the phone was seen. It drops no pin.
 */
export function PickMap({ value, start, onPick, className }: { value: Point | null; start?: Point | null; onPick: (p: Point) => void; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const opensAt = useRef(value ?? start);
  const cb = useRef(onPick);
  useEffect(() => { cb.current = onPick; }, [onPick]);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(MAP_WORKER_URL);
    const at = opensAt.current;
    const m = new MapLibreMap({ container: el.current, style: MAP_STYLE, center: at ? [at.lng, at.lat] : NEIGHBORHOOD_VIEW.center, zoom: at ? 15 : NEIGHBORHOOD_VIEW.zoom, attributionControl: { compact: true } });
    map.current = m;
    m.on('click', (e) => cb.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    return () => { marker.current?.remove(); marker.current = null; m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!value) { marker.current?.remove(); marker.current = null; return; }
    if (!marker.current) {
      const dot = document.createElement('div');
      dot.className = 'size-6 rounded-full border-[3px] border-ground bg-ink shadow-[0_0_0_6px_rgba(10,10,10,0.18)]';
      marker.current = new Marker({ element: dot }).setLngLat([value.lng, value.lat]).addTo(m);
    } else {
      marker.current.setLngLat([value.lng, value.lat]);
    }
    m.easeTo({ center: [value.lng, value.lat], duration: 250 });
  }, [value]);

  // MapLibre sets position: relative on its container, so the caller's positioning goes on a wrapper.
  return (
    <div className={className}>
      <div ref={el} className="h-full w-full" role="region" aria-label="Map. Tap where the waste is to drop a pin." />
    </div>
  );
}
