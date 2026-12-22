'use client';
// The resident's map: move it, zoom it, tap a mark. Two marks for waste (there, cleaned) and one for dog parks.
import { useEffect, useRef } from 'react';
import { Map as MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource, type PointLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Point, PublicTag } from '@/lib/data/types';
import type { DogPark } from '@/lib/geo/dogParks';
import { MAP_LIMITS, NEIGHBORHOOD_VIEW, inNeighborhood } from '@/lib/geo/neighborhood';
import { MAP_STYLE, MAP_WORKER_URL, dropoffIcon, prefersReducedMotion } from '@/lib/ui/map';
import { TOKENS } from '@/lib/ui/tokens';
import { FOCUS } from './ui';

const STREET_ZOOM = 16;
const REACH_PX = 22; // a mark counts as tapped within this distance, so every mark is a 44 px target

type Props = {
  tags: PublicTag[];
  parks: DogPark[];
  user?: Point | null;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Asked for when the location button is pressed and there is no location yet. */
  onLocate: () => void;
  className?: string;
};

const point = (id: string, kind: string, p: Point) => ({ type: 'Feature' as const, properties: { id, kind }, geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] } });
const features = (tags: PublicTag[], parks: DogPark[], only?: string | null) => ({
  type: 'FeatureCollection' as const,
  features: [
    ...parks.map((p) => point(p.id, 'park', p.point)),
    ...tags.map((t) => point(t.id, t.status === 'cleaned' ? 'cleaned' : 'waste', t.point)),
  ].filter((f) => only === undefined || f.properties.id === only),
});

/** Waste: a solid black dot. Cleaned: a white one with a check. Shape differs as well as colour. */
function markIcon(kind: 'waste' | 'cleaned'): ImageData {
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d')!;
  g.beginPath(); g.arc(24, 24, 19, 0, 7);
  g.fillStyle = kind === 'waste' ? TOKENS.ink : '#FFFFFF'; g.fill();
  g.lineWidth = 4; g.strokeStyle = kind === 'waste' ? '#FFFFFF' : TOKENS.quiet; g.stroke();
  if (kind === 'cleaned') { g.beginPath(); g.moveTo(15, 25); g.lineTo(21.5, 31.5); g.lineTo(33, 18); g.lineWidth = 5; g.stroke(); }
  return g.getImageData(0, 0, 48, 48);
}

export function ResidentMap({ tags, parks, user, selected, onSelect, onLocate, className = '' }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const me = useRef<Marker | null>(null);
  const ready = useRef(false);
  const follow = useRef(true); // keeps the resident in view until they move the map themselves
  const placed = useRef(false);
  const latest = useRef({ tags, parks, selected, onSelect });
  useEffect(() => { latest.current = { tags, parks, selected, onSelect }; }, [tags, parks, selected, onSelect]);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(MAP_WORKER_URL);
    const m = new MapLibreMap({ container: el.current, style: MAP_STYLE, ...NEIGHBORHOOD_VIEW, minZoom: 12, maxBounds: MAP_LIMITS, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true } });
    m.touchZoomRotate.disableRotation();
    map.current = m;
    m.on('dragstart', () => { follow.current = false; });
    m.on('load', () => {
      const { tags: t, parks: p, selected: s } = latest.current;
      m.addImage('waste', markIcon('waste'), { pixelRatio: 2 });
      m.addImage('cleaned', markIcon('cleaned'), { pixelRatio: 2 });
      m.addImage('park', dropoffIcon('available'), { pixelRatio: 2 });
      m.addSource('marks', { type: 'geojson', data: features(t, p) });
      m.addSource('chosen', { type: 'geojson', data: features(t, p, s) });
      m.addLayer({ id: 'chosen', type: 'circle', source: 'chosen', paint: { 'circle-radius': 19, 'circle-color': TOKENS.markAging, 'circle-stroke-color': TOKENS.ink, 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'marks', type: 'symbol', source: 'marks', layout: { 'icon-image': ['get', 'kind'] as unknown as string, 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
      ready.current = true;
    });
    m.on('click', (e) => {
      if (!ready.current) return;
      const { x, y } = e.point;
      const box: [PointLike, PointLike] = [[x - REACH_PX, y - REACH_PX], [x + REACH_PX, y + REACH_PX]];
      const near = m.queryRenderedFeatures(box, { layers: ['marks'] }).map((f) => {
        const at = m.project((f.geometry as unknown as { coordinates: [number, number] }).coordinates);
        return { id: String(f.properties.id), d: Math.hypot(at.x - x, at.y - y) };
      }).sort((a, b) => a.d - b.d)[0];
      latest.current.onSelect(near?.id ?? null);
    });
    return () => { ready.current = false; placed.current = false; me.current?.remove(); me.current = null; m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    (m.getSource('marks') as GeoJSONSource | undefined)?.setData(features(tags, parks));
    (m.getSource('chosen') as GeoJSONSource | undefined)?.setData(features(tags, parks, selected));
  }, [tags, parks, selected]);

  const lat = user?.lat, lng = user?.lng;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (lat === undefined || lng === undefined) { me.current?.remove(); me.current = null; return; }
    if (!me.current) {
      const dot = document.createElement('div');
      dot.className = 'size-5 rounded-full border-[3px] border-ink bg-brand shadow-[0_0_0_8px_rgba(10,10,10,0.18)]';
      me.current = new Marker({ element: dot }).setLngLat([lng, lat]).addTo(m);
    } else me.current.setLngLat([lng, lat]);
    if (!follow.current || !inNeighborhood({ lat, lng })) return;
    if (!placed.current) { placed.current = true; m.jumpTo({ center: [lng, lat], zoom: STREET_ZOOM }); }
    else m.easeTo({ center: [lng, lat], duration: prefersReducedMotion() ? 0 : 400 });
  }, [lat, lng]);

  function toMe() {
    follow.current = true;
    if (lat === undefined || lng === undefined) { onLocate(); return; }
    if (inNeighborhood({ lat, lng })) map.current?.easeTo({ center: [lng, lat], zoom: STREET_ZOOM, duration: prefersReducedMotion() ? 0 : 400 });
  }

  // MapLibre sets position: relative on its container, so the caller's positioning goes on a wrapper.
  return (
    <div className={className}>
      <div ref={el} className="h-full w-full [&_.maplibregl-ctrl-bottom-right]:mb-5" role="region" aria-label="Map of logged waste, cleaned spots and dog parks. Tap a mark to read about it." />
      <button type="button" onClick={toMe} aria-label="Show where I am" className={`absolute bottom-16 right-3 z-10 flex size-12 items-center justify-center rounded-full border border-rule bg-card text-ink ${FOCUS}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 11 21 3l-8 18-2.2-7.8z" /></svg>
      </button>
    </div>
  );
}
