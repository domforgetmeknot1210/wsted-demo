'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '@/components/useStore';
import type { Profile } from '@/lib/data/types';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { DEMO_MODE } from '@/lib/ui/demo';

/**
 * The store plus the signed-in profile. In demo mode a tab with no account signs in as the demo resident. A tab that
 * comes back from the admin side goes back to this phone's own resident, so nothing here is logged as the admin.
 */
export function useResident() {
  const store = useStore();
  const [me, setMe] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  // Someone signed in while this screen was open: the lock on the map opens admin. Signing the resident in now would undo it.
  const taken = useRef(false);

  const refresh = useCallback(async () => {
    if (!store) return;
    let who = await store.whoami().catch(() => null);
    if ((!who && DEMO_MODE) || who?.role === 'admin' || who?.role === 'contractor') {
      who = await (taken.current ? store.whoami() : store.signInAs(DEMO_ACCOUNTS.resident)).catch(() => null);
    }
    setMe(who);
    setReady(true);
  }, [store]);

  useEffect(() => {
    if (!store) return;
    taken.current = false;
    const first = setTimeout(refresh, 0);
    const offSession = store.subscribe('session', () => { taken.current = true; });
    const off = store.subscribe('profiles', () => { refresh(); });
    return () => { clearTimeout(first); off(); offSession(); };
  }, [store, refresh]);

  return { store, me, ready, refresh };
}
