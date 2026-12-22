'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point } from '@/lib/data/types';
import { readDemoLocation, scatteredDemoSpot, writeDemoLocation } from '@/lib/ui/demo';

export type LocStatus = 'locating' | 'ok' | 'denied' | 'unavailable';
export type LocSource = 'gps' | 'demo' | 'pin';

/** How long to look before offering the map. The phone's own timeout does not run while it waits for permission. */
export const SLOW_AFTER_MS = 5_000;

/**
 * Current position from the browser, with a manual override (demo location or a dropped pin).
 * `perReport` forgets the last position each time the page opens: Next keeps a page's state after you leave it, so a
 * report could otherwise start with the place of the one before.
 */
export function useLocation({ perReport = false }: { perReport?: boolean } = {}) {
  const [gps, setGps] = useState<Point | null>(null);
  const [lastSeen, setLastSeen] = useState<Point | null>(null);
  const [status, setStatus] = useState<LocStatus>('locating');
  const [needsMap, setNeedsMap] = useState(false);
  const [manual, setManualState] = useState<{ point: Point; source: LocSource } | null>(null);
  const watch = useRef<number | null>(null);
  const slow = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searching = useRef(false);

  const stop = useCallback(() => {
    if (watch.current !== null && typeof navigator !== 'undefined') navigator.geolocation?.clearWatch(watch.current);
    watch.current = null;
    if (slow.current) clearTimeout(slow.current);
    slow.current = null;
  }, []);

  const search = useCallback((maximumAge: number) => {
    stop();
    searching.current = false;
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setStatus('unavailable'); setNeedsMap(true); return; }
    searching.current = true;
    setStatus('locating');
    const settled = () => { searching.current = false; if (slow.current) clearTimeout(slow.current); slow.current = null; };
    slow.current = setTimeout(() => setNeedsMap(true), SLOW_AFTER_MS);
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        settled();
        const here = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: Math.round(pos.coords.accuracy) };
        setGps(here); setLastSeen(here); setStatus('ok');
      },
      (err) => { settled(); setStatus(err.code === 1 ? 'denied' : 'unavailable'); setNeedsMap(true); },
      { enableHighAccuracy: true, maximumAge, timeout: 15_000 },
    );
  }, [stop]);

  const locate = useCallback(() => search(10_000), [search]);
  /** Look again from nothing, with no position the phone saved earlier. The map stays if it is already showing. */
  const retry = useCallback(() => { setGps(null); search(0); }, [search]);
  /** A new report or a new photo: the last position no longer counts. */
  const startFresh = useCallback(() => {
    setNeedsMap(false);
    // The demo location moves a little each time, so one demo report after another is not taken for the same spot.
    if (readDemoLocation()) { const next = scatteredDemoSpot(); writeDemoLocation(next); setManualState({ point: next, source: 'demo' }); }
    retry();
  }, [retry]);
  const showMap = useCallback(() => setNeedsMap(true), []);

  useEffect(() => {
    const t = setTimeout(() => {
      const saved = readDemoLocation();
      setManualState(saved ? { point: saved, source: 'demo' } : null);
      if (perReport) startFresh(); else locate();
    }, 0);
    return () => { clearTimeout(t); stop(); };
  }, [perReport, startFresh, locate, stop]);

  // The camera or another app covers the page, and a phone may drop a search that was under way. Begin it again.
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && searching.current) search(0); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [search]);

  const setManual = useCallback((point: Point | null, source: LocSource = 'demo') => {
    setManualState(point ? { point, source } : null);
    if (!point) writeDemoLocation(null);
    else if (source === 'demo') writeDemoLocation(point);
  }, []);

  const point = manual?.point ?? gps;
  const source: LocSource | null = manual ? manual.source : gps ? 'gps' : null;
  return {
    point, source, status: manual ? ('ok' as LocStatus) : status, needsMap: needsMap && !manual, lastSeen,
    locate, retry, startFresh, showMap, setManual,
  };
}
