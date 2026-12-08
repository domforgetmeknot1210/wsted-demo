'use client';
// Browser hooks for the operator screens: clock, GPS with a demo override, small stored flags, object URLs.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { QueueItem } from '@/lib/data/DataStore';
import type { Point } from '@/lib/data/types';
import { DEMO_LOCATION_KEY, writeDemoLocation } from '@/lib/ui/demo';
import { LocationError, isApplePlatform, nearbyBanner, newNearbyTags, type BannerAlert } from './helpers';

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

const nearbyAlertsStore = makeStored('local', 'wsted.nearbyAlerts');

// The demo location is one per-tab sessionStorage value shared with the resident screens (lib/ui/demo).
const demoListeners = new Set<() => void>();
export function setDemoPoint(p: Point | null) {
  writeDemoLocation(p);
  demoListeners.forEach((l) => l());
}
function subscribeDemo(cb: () => void) {
  demoListeners.add(cb);
  const onStorage = (e: StorageEvent) => { if (e.key === DEMO_LOCATION_KEY) cb(); };
  window.addEventListener('storage', onStorage);
  return () => { demoListeners.delete(cb); window.removeEventListener('storage', onStorage); };
}
const readDemoRaw = () => { try { return sessionStorage.getItem(DEMO_LOCATION_KEY) ?? ''; } catch { return ''; } };

/** V3: optional nearby alerts. A device preference, off by default. */
export function useNearbyAlerts(): [boolean, (on: boolean) => void] {
  const raw = nearbyAlertsStore.use();
  return [raw === 'on', (on) => nearbyAlertsStore.set(on ? 'on' : null)];
}

/**
 * V3: tells a volunteer, in the app, when a new open tag appears near them while the screen is open.
 * Built on the store's own change events and queue, so it works with web push off.
 * Only tags reported after alerts went on alert; tags already there when you arrive or move are not
 * "new", however the queue happens to load.
 */
export function useNearbyTagAlerts(items: QueueItem[], myId: string, enabled: boolean, ready: boolean) {
  const seen = useRef<Set<string> | null>(null);
  const since = useRef(0);
  const [alerts, setAlerts] = useState<BannerAlert[]>([]);

  useEffect(() => {
    if (!enabled) {
      seen.current = null;
      const t = setTimeout(() => setAlerts([]), 0);
      return () => clearTimeout(t);
    }
    if (!ready) return;
    if (seen.current === null) { seen.current = new Set(); since.current = Date.now(); }
    const fresh = newNearbyTags(seen.current, items, myId).filter((t) => Date.parse(t.createdAt) >= since.current);
    if (fresh.length === 0) return;
    fresh.forEach((t) => seen.current!.add(t.id));
    const at = new Date().toISOString();
    const byId = new Map(items.flatMap((i) => (i.tag ? [[i.tag.id, i] as const] : [])));
    const t = setTimeout(() => setAlerts((prev) => [...fresh.map((tag) => nearbyBanner({ tag, distanceM: byId.get(tag.id)?.distanceM }, at)), ...prev]), 0);
    return () => clearTimeout(t);
  }, [items, myId, enabled, ready]);

  const dismiss = useCallback((id: string) => setAlerts((prev) => prev.filter((a) => a.id !== id)), []);
  return { alerts, dismiss };
}

// ---- Location -------------------------------------------------------------------------------

export interface CurrentPoint {
  point: Point | null;
  source: 'demo' | 'gps' | 'none';
  error: string | null;
  /** A fresh fix for a 25 m check. Uses the demo point when one is set. */
  getFix: () => Promise<Point>;
}

const GPS_FAILED = "Can't read your location. Turn on location access (or use demo location).";

export function useCurrentPoint(): CurrentPoint {
  const raw = useSyncExternalStore(subscribeDemo, readDemoRaw, () => '');
  const demo = useMemo<Point | null>(() => { try { return raw ? (JSON.parse(raw) as Point) : null; } catch { return null; } }, [raw]);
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
      if (!('geolocation' in navigator)) return reject(new LocationError());
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracyM: pos.coords.accuracy }),
        () => reject(new LocationError()),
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
