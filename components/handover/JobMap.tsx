'use client';
// Where the spots on a job sheet are: a black disc for each, with its number, a white one once it is cleaned.
import { useEffect, useRef } from 'react';
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { JobSheetSpot } from '@/lib/data/types';
import { NEIGHBORHOOD_VIEW } from '@/lib/geo/neighborhood';
import { MAP_STYLE, MAP_WORKER_URL } from '@/lib/ui/map';

export function JobMap({ spots, className = '' }: { spots: JobSheetSpot[]; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(MAP_WORKER_URL);
    const m = new MapLibreMap({
      container: el.current, style: MAP_STYLE, ...NEIGHBORHOOD_VIEW, dragRotate: false, pitchWithRotate: false,
      cooperativeGestures: true, attributionControl: false, canvasContextAttributes: { preserveDrawingBuffer: true }, // so it prints
    });
    m.addControl(new AttributionControl({ compact: true }), 'top-left');
    const box = new LngLatBounds();
    // Oldest first, so the newest sits on top where they crowd together.
    for (const s of [...spots].reverse()) {
      const d = document.createElement('div');
      d.className = `flex h-7 min-w-7 items-center justify-center rounded-full border-2 px-1 text-xs font-bold tabular-nums ${s.state === 'cleaned' ? 'border-ink bg-card text-ink' : 'border-card bg-ink text-card'}`;
      d.textContent = s.spotNumber ? String(s.spotNumber) : '';
      new Marker({ element: d }).setLngLat([s.point.lng, s.point.lat]).addTo(m);
      box.extend([s.point.lng, s.point.lat]);
    }
    if (!box.isEmpty()) m.fitBounds(box, { padding: 48, maxZoom: 18, animate: false });
    return () => m.remove();
  }, [spots]);
  return <div className={className}><div ref={el} className="h-full w-full" role="region" aria-label="Map of the spots" /></div>;
}
