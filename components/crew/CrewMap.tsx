'use client';
// The map behind the crew screen: a black disc with its chalk number for each spot, and where the phone is.
import { useEffect, useRef } from 'react';
import { AttributionControl, Map as MapLibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { CrewSpot, Point } from '@/lib/data/types';
import { inNeighborhood, MAP_LIMITS, NEIGHBORHOOD_VIEW } from '@/lib/geo/neighborhood';
import { SHOW_BUILDINGS } from '@/lib/ui/features';
import { MAP_STYLE, MAP_WORKER_URL, prefersReducedMotion } from '@/lib/ui/map';

const STREET_ZOOM = 17;
/** What the switch and the sheet cover. */
const SHEET = 0.62; // how far up an open spot's sheet reaches
const COVERED = { top: SHOW_BUILDINGS ? 200 : 130, bottom: 330, left: 0, right: 0 };

export function CrewMap({ spots, here, selected, onSpot, onPlace, className }: {
  spots: CrewSpot[]; here: Point | null; selected: string | null; onSpot: (id: string) => void;
  /** Set while the phone can't find itself: a tap on the map says where they are. */
  onPlace?: (p: Point) => void; className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const me = useRef<Marker | null>(null);
  const placed = useRef(false);
  const latest = useRef({ onSpot, onPlace });
  useEffect(() => { latest.current = { onSpot, onPlace }; }, [onSpot, onPlace]);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(MAP_WORKER_URL);
    const m = new MapLibreMap({ container: el.current, style: MAP_STYLE, ...NEIGHBORHOOD_VIEW, minZoom: 12, maxBounds: MAP_LIMITS, dragRotate: false, pitchWithRotate: false, attributionControl: false });
    m.addControl(new AttributionControl({ compact: true }), 'top-left');
    m.touchZoomRotate.disableRotation();
    m.setPadding(COVERED);
    m.on('click', (e) => latest.current.onPlace?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    map.current = m;
    const mine = markers.current;
    return () => { mine.clear(); me.current = null; placed.current = false; m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const gone = new Set(markers.current.keys());
    for (const s of spots) {
      gone.delete(s.id);
      let mark = markers.current.get(s.id);
      if (!mark) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'flex size-11 items-center justify-center'; // before the map adds its own class, which places it
        b.addEventListener('click', (e) => { e.stopPropagation(); latest.current.onSpot(s.id); });
        mark = new Marker({ element: b }).setLngLat([s.point.lng, s.point.lat]).addTo(m);
        markers.current.set(s.id, mark);
      }
      const b = mark.getElement();
      const on = s.id === selected;
      b.setAttribute('aria-label', s.spotNumber ? `Spot number ${s.spotNumber}` : 'Spot with no number');
      // The button is 44 px; the disc inside it is smaller, so close spots stay apart.
      b.style.zIndex = on ? '2' : '1';
      const disc = document.createElement('span');
      disc.className = `flex h-8 min-w-8 items-center justify-center rounded-full border-2 px-1 text-sm font-bold tabular-nums ${on ? 'border-ink bg-card text-ink' : 'border-card bg-ink text-card'}`;
      disc.textContent = s.spotNumber ? String(s.spotNumber) : '–';
      b.replaceChildren(disc);
    }
    for (const id of gone) { markers.current.get(id)?.remove(); markers.current.delete(id); }
  }, [spots, selected]);

  const at = spots.find((s) => s.id === selected)?.point;
  const toLat = at?.lat, toLng = at?.lng;
  useEffect(() => {
    if (toLat !== undefined && toLng !== undefined) map.current?.easeTo({ center: [toLng, toLat], padding: { ...COVERED, bottom: Math.round(window.innerHeight * SHEET) }, duration: prefersReducedMotion() ? 0 : 300 });
  }, [toLat, toLng]);

  const lat = here?.lat, lng = here?.lng;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (lat === undefined || lng === undefined) { me.current?.remove(); me.current = null; return; }
    if (!me.current) {
      const dot = document.createElement('div');
      dot.className = 'size-[22px] rounded-full border-[2.5px] border-ink bg-card shadow-[0_0_0_10px_rgba(0,0,0,0.14)]';
      me.current = new Marker({ element: dot }).setLngLat([lng, lat]).addTo(m);
    } else me.current.setLngLat([lng, lat]);
    if (!placed.current && inNeighborhood({ lat, lng })) { placed.current = true; m.jumpTo({ center: [lng, lat], zoom: STREET_ZOOM }); }
  }, [lat, lng]);

  return <div className={className}><div ref={el} className={`h-full w-full ${SHOW_BUILDINGS ? '[&_.maplibregl-ctrl-top-left]:mt-[13rem]' : '[&_.maplibregl-ctrl-top-left]:mt-[8.5rem]'}`} role="region" aria-label="Map of spots to clean" /></div>;
}
