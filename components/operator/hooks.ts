'use client';
// Browser hooks for the operator screens: clock, GPS with a demo override, small stored flags, object URLs.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { Point } from '@/lib/data/types';
import { isApplePlatform } from './helpers';

/** Demo controls show on deployed demos (NEXT_PUBLIC_DEMO_MODE=true) and in local development. */
export const DEMO_TOOLS = process.env.NEXT_PUBLIC_DEMO_MODE === 'true' || process.env.NODE_ENV === 'development';

/** Re-renders on an interval so ages and countdowns stay current. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

// ---- Tiny stored value, shared between components in this tab -------------------------------

function makeStored(area: 'session' | 'local', key: string) {
  const listeners = new Set<() => void>();
  const storage = () => (area === 'session' ? window.sessionStorage : window.localStorage);
  const read = () => { try { return storage().getItem(key) ?? ''; } catch { return ''; } };
  return {
    use(): string {
      const subscribe = (cb: () => void) => {
        listeners.add(cb);
        const onStorage = (e: StorageEvent) => { if (e.key === key) cb(); };
        window.addEventListener('storage', onStorage);
        return () => { listeners.delete(cb); window.removeEventListener('storage', onStorage); };
      };
      return useSyncExternalStore(subscribe, read, () => '');
    },
    set(value: string | null) {
      try { if (value === null) storage().removeItem(key); else storage().setItem(key, value); } catch { /* private mode: nothing to keep */ }
      listeners.forEach((l) => l());
    },
  };
}

const demoPointStore = makeStored('session', 'wsted.demoPoint');
const nearbyAlertsStore = makeStored('local', 'wsted.nearbyAlerts');

export const setDemoPoint = (p: Point | null) => demoPointStore.set(p ? JSON.stringify(p) : null);

/** V3: optional nearby alerts. Kept on this device; it takes effect when push notifications arrive. Off by default. */
export function useNearbyAlerts(): [boolean, (on: boolean) => void] {
  const raw = nearbyAlertsStore.use();
  return [raw === 'on', (on) => nearbyAlertsStore.set(on ? 'on' : null)];
}

// ---- Location -------------------------------------------------------------------------------

export interface CurrentPoint {
  point: Point | null;
  source: 'demo' | 'gps' | 'none';
  error: string | null;
  /** A fresh fix for a 25 m check. Uses the demo point when one is set. */
  getFix: () => Promise<Point>;
}

const GPS_FAILED = "Can't read your location. Allow location access and try again.";

export function useCurrentPoint(): CurrentPoint {
  const raw = demoPointStore.use();
  const demo = useMemo(() => (raw ? (JSON.parse(raw) as Point) : null), [raw]);
  const [gps, setGps] = useState<Point | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (demo) return;
    if (!('geolocation' in navigator)) { const t = setTimeout(() => setError(GPS_FAILED), 0); return () => clearTimeout(t); }
    const id = navigator.geolocation.watchPosition(
      (pos) => { setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: pos.coords.accuracy }); setError(null); },
      () => setError(GPS_FAILED),
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [demo]);

  const getFix = useCallback((): Promise<Point> => {
    if (demo) return Promise.resolve(demo);
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) return reject(new Error(GPS_FAILED));
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: pos.coords.accuracy }),
        () => reject(new Error(GPS_FAILED)),
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 5_000 },
      );
    });
  }, [demo]);

  const point = demo ?? gps;
  return { point, source: demo ? 'demo' : gps ? 'gps' : 'none', error: demo ? null : error, getFix };
}

// ---- Misc -----------------------------------------------------------------------------------

export function useIsApple(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => isApplePlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
    () => false,
  );
}

/** An object URL for a blob, revoked when the blob changes or the screen unmounts. */
export function useObjectUrl(blob: Blob | undefined | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    const t = setTimeout(() => setUrl(u), 0);
    return () => { clearTimeout(t); URL.revokeObjectURL(u); setUrl(null); };
  }, [blob]);
  return blob ? url : null;
}
