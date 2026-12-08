'use client';
import { useCallback, useEffect, useState } from 'react';
import type { DataStore, QueueItem } from '@/lib/data/DataStore';
import type { AppNotification, Point, Profile, Zone } from '@/lib/data/types';

export interface CrewHome {
  loaded: boolean;
  me: Profile | null;
  items: QueueItem[];
  zones: Zone[];
  notifications: AppNotification[];
  setMe: (p: Profile) => void;
  error: string | null;
}

/** Loads the profile, queue, zones and notifications, and reloads on any store change. */
export function useCrewHome(store: DataStore | null, point: Point | null): CrewHome {
  const [state, setState] = useState<Omit<CrewHome, 'setMe'>>({ loaded: false, me: null, items: [], zones: [], notifications: [], error: null });
  // About 1 m of precision is plenty; it stops GPS jitter from reloading the queue every second.
  const lat = point?.lat, lng = point?.lng;

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const me = await store.whoami();
      if (!me || (me.role !== 'contractor' && me.role !== 'volunteer')) {
        setState({ loaded: true, me, items: [], zones: [], notifications: [], error: null });
        return;
      }
      const from = lat !== undefined && lng !== undefined ? { lat, lng } : undefined;
      const [items, zones, notifications] = await Promise.all([
        store.listQueue(from),
        store.listZones(),
        // Volunteers never get dispatch or overdue alerts, so they do not even ask.
        me.role === 'contractor' ? store.listNotifications() : Promise.resolve([]),
      ]);
      setState({ loaded: true, me, items, zones, notifications, error: null });
    } catch {
      setState((s) => ({ ...s, loaded: true, error: "Couldn't load the queue. Try again in a moment." }));
    }
  }, [store, lat, lng]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('all', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  const setMe = useCallback((p: Profile) => setState((s) => ({ ...s, me: p })), []);
  return { ...state, setMe };
}
