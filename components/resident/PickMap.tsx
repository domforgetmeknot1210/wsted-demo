'use client';
import { useEffect, useRef } from 'react';
import { Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Point } from '@/lib/data/types';
import { WILLIAMSBURG_VIEW } from '@/lib/geo/williamsburg';

// Same basemap and worker as TagMap (see components/TagMap.tsx).
const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const WORKER_URL = '/maplibre/maplibre-gl-worker.mjs';

/** A small map for dropping a pin when GPS is off (R1). Tap to place; tap again to move it. */
export function PickMap({ value, onPick, className }: { value: Point | null; onPick: (p: Point) => void; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const cb = useRef(onPick);
  useEffect(() => { cb.current = onPick; }, [onPick]);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(WORKER_URL);
    const m = new MapLibreMap({ container: el.current, style: STYLE, center: WILLIAMSBURG_VIEW.center, zoom: 15, attributionControl: { compact: true } });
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
