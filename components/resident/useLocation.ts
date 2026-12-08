'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point } from '@/lib/data/types';

export type LocStatus = 'locating' | 'ok' | 'denied' | 'unavailable';
export type LocSource = 'gps' | 'demo' | 'pin';

const DEMO_KEY = 'wsted.demoLoc';

/** Current position from the browser, with a manual override (demo location or a dropped pin). */
export function useLocation() {
  const [gps, setGps] = useState<Point | null>(null);
  const [status, setStatus] = useState<LocStatus>('locating');
  const [manual, setManualState] = useState<{ point: Point; source: LocSource } | null>(null);
  const watch = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (watch.current !== null && typeof navigator !== 'undefined') navigator.geolocation?.clearWatch(watch.current);
    watch.current = null;
  }, []);

  const locate = useCallback(() => {
    stop();
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setStatus('unavailable'); return; }
    setStatus('locating');
    watch.current = navigator.geolocation.watchPosition(
      (pos) => { setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: Math.round(pos.coords.accuracy) }); setStatus('ok'); },
      (err) => setStatus(err.code === 1 ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
    );
  }, [stop]);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const saved = sessionStorage.getItem(DEMO_KEY);
        if (saved) setManualState({ point: JSON.parse(saved) as Point, source: 'demo' });
      } catch { /* no storage: fine */ }
      locate();
    }, 0);
    return () => { clearTimeout(t); stop(); };
  }, [locate, stop]);

  const setManual = useCallback((point: Point | null, source: LocSource = 'demo') => {
    setManualState(point ? { point, source } : null);
    try {
      if (!point) sessionStorage.removeItem(DEMO_KEY);
      else if (source === 'demo') sessionStorage.setItem(DEMO_KEY, JSON.stringify(point));
    } catch { /* ignore */ }
  }, []);

  const point = manual?.point ?? gps;
  const source: LocSource | null = manual ? manual.source : gps ? 'gps' : null;
  return { point, source, status: manual ? ('ok' as LocStatus) : status, locate, setManual };
}
