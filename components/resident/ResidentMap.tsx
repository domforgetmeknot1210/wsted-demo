'use client';
// The resident's map: move it, zoom it, tap a mark. A black dot for waste (bigger for more), a white
// one with a ! to steer clear of, the WB disc once our team has cleaned it, and a square for a drop-off.
import { useEffect, useRef } from 'react';
import { AttributionControl, Map as MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource, type PointLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Bounds, Point, PublicTag } from '@/lib/data/types';
import type { DogPark } from '@/lib/geo/dogParks';
import { MAP_LIMITS, NEIGHBORHOOD_VIEW, inNeighborhood } from '@/lib/geo/neighborhood';
import { MAP_STYLE, MAP_WORKER_URL, dropoffIcon, prefersReducedMotion } from '@/lib/ui/map';
import { MARK_RADIUS, SPOT_MARKS, markIcon, spotMark, type SpotMark } from '@/lib/ui/spots';
import { TOKENS } from '@/lib/ui/tokens';
import { FOCUS, ROUND } from './ui';

const STREET_ZOOM = 16;
/** What the heading and the buttons cover, in pixels. The map treats the space between them as its middle. */
const COVERED = { top: 190, bottom: 170, left: 0, right: 0 };
const CARD_PX = 370; // the same at the bottom, with the card for a tapped mark open
const REACH_PX = 22; // a mark counts as tapped within this distance, so every mark is a 44 px target

type Props = {
  tags: PublicTag[];
  parks: DogPark[];
  user?: Point | null;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Asked for when the location button is pressed and there is no location yet. */
  onLocate: () => void;
  /** The part of the map on screen, each time it settles. */
  onView?: (view: Bounds) => void;
  /** The ? button: what the marks mean. */
  onKey: () => void;
  className?: string;
};

// Higher numbers are drawn on top: a spot to steer clear of is never hidden under another mark.
const ON_TOP: Record<SpotMark, number> = { test: 1, cleaned: 2, 'waste-large': 3, 'waste-medium': 4, 'waste-small': 5, steer: 6 };
const PARK_RADIUS = 10;

const point = (id: string, kind: string, order: number, r: number, p: Point) => ({ type: 'Feature' as const, properties: { id, kind, order, r }, geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] } });
const features = (tags: PublicTag[], parks: DogPark[], only?: string | null) => ({
  type: 'FeatureCollection' as const,
  features: [
    ...parks.map((p) => point(p.id, 'park', 0, PARK_RADIUS, p.point)),
    ...tags.map((t) => { const mark = spotMark(t); return point(t.id, mark, ON_TOP[mark], MARK_RADIUS[mark], t.point); }),
  ].filter((f) => only === undefined || f.properties.id === only),
});

export function ResidentMap({ tags, parks, user, selected, onSelect, onLocate, onView, onKey, className = '' }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const me = useRef<Marker | null>(null);
  const ready = useRef(false);
  const follow = useRef(true); // keeps the resident in view until they move the map themselves
  const placed = useRef(false);
  const latest = useRef({ tags, parks, selected, onSelect, onView });
  useEffect(() => { latest.current = { tags, parks, selected, onSelect, onView }; }, [tags, parks, selected, onSelect, onView]);

  useEffect(() => {
    if (!el.current) return;
    setWorkerUrl(MAP_WORKER_URL);
    const m = new MapLibreMap({ container: el.current, style: MAP_STYLE, ...NEIGHBORHOOD_VIEW, minZoom: 12, maxBounds: MAP_LIMITS, dragRotate: false, pitchWithRotate: false, attributionControl: false });
    m.addControl(new AttributionControl({ compact: true }), 'bottom-left');
    m.touchZoomRotate.disableRotation();
    m.setPadding(COVERED);
    map.current = m;
    m.on('dragstart', () => { follow.current = false; });
    const tellView = () => {
      // Only the part people can see, so "in view" never counts a spot hidden behind the heading or the buttons.
      const { clientWidth: w, clientHeight: h } = m.getContainer();
      const a = m.unproject([0, COVERED.top]), b = m.unproject([w, Math.max(COVERED.top, h - COVERED.bottom)]);
      latest.current.onView?.({ north: a.lat, south: b.lat, east: b.lng, west: a.lng });
    };
    m.on('moveend', tellView);
    m.on('load', () => {
      tellView();
      const { tags: t, parks: p, selected: s } = latest.current;
      for (const mark of SPOT_MARKS) m.addImage(mark, markIcon(mark), { pixelRatio: 2 });
      const wb = new Image();
      wb.onload = () => { if (map.current === m) m.updateImage('cleaned', markIcon('cleaned', wb)); };
      wb.src = '/brand/wb-mark.png';
      m.addImage('park', dropoffIcon('available'), { pixelRatio: 2 });
      m.addSource('marks', { type: 'geojson', data: features(t, p) });
      m.addSource('chosen', { type: 'geojson', data: features(t, p, s) });
      m.addLayer({ id: 'chosen', type: 'circle', source: 'chosen', paint: { 'circle-radius': ['+', ['get', 'r'], 8], 'circle-color': TOKENS.card, 'circle-opacity': 0.85, 'circle-stroke-color': TOKENS.ink, 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'marks', type: 'symbol', source: 'marks', layout: { 'icon-image': ['get', 'kind'] as unknown as string, 'symbol-sort-key': ['get', 'order'] as unknown as number, 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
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

  // The card for a tapped mark covers the lower half, so a mark down there is moved up into sight.
  useEffect(() => {
    const m = map.current;
    const at = selected && (tags.find((t) => t.id === selected)?.point ?? parks.find((p) => p.id === selected)?.point);
    if (!m || !at) return;
    const { x, y } = m.project([at.lng, at.lat]), { clientWidth: w, clientHeight: h } = m.getContainer();
    const aside = x < 30 || x > w - 30; // picked from the list, it can be anywhere
    if (!aside && y > 80 && y < h - CARD_PX - 30) return;
    follow.current = false;
    m.panBy([aside ? x - w / 2 : 0, y - (80 + h - CARD_PX) / 2], { duration: prefersReducedMotion() ? 0 : 300 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when another mark is chosen, not each time the list reloads
  }, [selected]);

  const lat = user?.lat, lng = user?.lng;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (lat === undefined || lng === undefined) { me.current?.remove(); me.current = null; return; }
    if (!me.current) {
      const dot = document.createElement('div');
      // White with an arrow: yellow means cleaned on this map.
      dot.className = 'flex size-[26px] items-center justify-center rounded-full border-[2.5px] border-ink bg-card text-ink shadow-[0_0_0_12px_rgba(0,0,0,0.14)]';
      dot.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1.5 21 22l-9-4.6L3 22z" /></svg>';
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
      <div ref={el} className={`h-full w-full [&_.maplibregl-ctrl-bottom-left]:mb-[calc(10rem+env(safe-area-inset-bottom))] [&_.maplibregl-ctrl-bottom-left]:ml-2.5`} role="region" aria-label="Map of logged waste, cleaned spots and drop-offs. Tap a mark to read about it." />
      <div className="absolute bottom-[calc(10.5rem+env(safe-area-inset-bottom))] right-5 z-10 flex flex-col gap-2.5">
        <button type="button" onClick={onKey} aria-label="What the marks mean" className={`${ROUND} ${FOCUS}`}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.5c-.7.3-1 .8-1 1.5M12 16.6v.01" /></svg>
        </button>
        <button type="button" onClick={toMe} aria-label="Show where I am" className={`${ROUND} ${FOCUS}`}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M20 4 4 10.8l7 2.2 2.2 7z" /></svg>
        </button>
      </div>
    </div>
  );
}
