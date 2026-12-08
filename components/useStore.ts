'use client';
import { useEffect, useState } from 'react';
import type { DataStore } from '@/lib/data/DataStore';

/** The data store, created in the browser only (IndexedDB has no server side). */
export function useStore(): DataStore | null {
  const [store, setStore] = useState<DataStore | null>(null);
  useEffect(() => {
    let alive = true;
    import('@/lib/data').then(({ getStore }) => { if (alive) setStore(getStore()); });
    return () => { alive = false; };
  }, []);
  return store;
}
