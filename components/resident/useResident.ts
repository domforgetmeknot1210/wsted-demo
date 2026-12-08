'use client';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '@/components/useStore';
import type { Profile } from '@/lib/data/types';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { DEMO_ENABLED } from './helpers';

/** The store plus the signed-in profile. In demo mode a tab with no account signs in as the demo resident. */
export function useResident() {
  const store = useStore();
  const [me, setMe] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    if (!store) return;
    let who = await store.whoami().catch(() => null);
    if (!who && DEMO_ENABLED) who = await store.signInAs(DEMO_ACCOUNTS.resident).catch(() => null);
    setMe(who);
    setReady(true);
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(refresh, 0);
    const off = store.subscribe('profiles', () => { refresh(); });
    return () => { clearTimeout(first); off(); };
  }, [store, refresh]);

  return { store, me, ready, refresh };
}
