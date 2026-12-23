'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Profile } from '@/lib/data/types';
import type { TeamAccess } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';
import { PasscodeDialog } from './PasscodeDialog';
import { useStore } from './useStore';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { DEMO_MODE } from '@/lib/ui/demo';

type Demo = { id: string; label: string; href: string };
const DEMO: Demo[] = [
  { id: DEMO_ACCOUNTS.resident, label: 'Resident', href: '/r' },
  { id: DEMO_ACCOUNTS.contractor, label: 'Contractor', href: '/op' },
  { id: DEMO_ACCOUNTS.volunteer, label: 'Volunteer', href: '/op' },
  { id: DEMO_ACCOUNTS.admin, label: 'Admin', href: '/admin' },
];

// On in local development by default; set NEXT_PUBLIC_DEMO_MODE=true on deployed demos.
const SHOW = DEMO_MODE;

const LOCK = 'lock';

/**
 * Presenter menu to jump between demo accounts. Each tab keeps its own account. In the shared build the server asks
 * for the team passcode before it lets a phone act as anyone but its own resident.
 */
export function RoleSwitcher() {
  const store = useStore();
  const router = useRouter();
  const [me, setMe] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<TeamAccess>('locked');
  const [asking, setAsking] = useState<Demo | null>(null); // the view waiting for the passcode

  useEffect(() => {
    if (!store) return;
    const read = () => { store.whoami().then(setMe).catch(() => {}); store.teamAccess().then(setAccess).catch(() => {}); };
    const first = setTimeout(read, 0);
    const off = store.subscribe('session', read); // auto sign-in, Reset, View as admin
    return () => { clearTimeout(first); off(); };
  }, [store]);
  if (!SHOW) return null;

  async function pick(d: Demo) {
    if (!store) return;
    try {
      setMe(await store.signInAs(d.id));
      setError(null);
      router.push(d.href);
    } catch (e) {
      if (e instanceof DataError && e.code === 'passcode_required') setAsking(d);
      else setError('Reset the demo first to load the demo accounts.');
    }
  }

  async function lock() {
    if (!store) return;
    try { await store.lockTeam(); setError(null); router.push('/r'); } catch { setError('Could not lock this phone. Try again.'); }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <label className="label" htmlFor="role-switcher">Demo · view as</label>
      <select
        id="role-switcher"
        disabled={!store} // a pick made before the data store is ready would be dropped without a word
        className="h-11 rounded-lg border border-rule bg-card px-3 text-sm disabled:opacity-40"
        value={DEMO.find((d) => d.id === me?.id)?.id ?? (me?.live && me.role === 'resident' ? DEMO_ACCOUNTS.resident : '')}
        onChange={(e) => { if (e.target.value === LOCK) { lock(); return; } const d = DEMO.find((x) => x.id === e.target.value); if (d) pick(d); }}
      >
        <option value="" disabled>Choose a role</option>
        {DEMO.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        {access === 'unlocked' && <option value={LOCK}>Lock this phone</option>}
      </select>
      {error && <p role="alert" className="text-sm text-ink"><span aria-hidden="true">⚠︎ </span>Problem: {error}</p>}
      {asking && store && <PasscodeDialog store={store} onClose={() => setAsking(null)} onUnlocked={() => { const d = asking; setAsking(null); pick(d); }} />}
    </div>
  );
}
