'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Profile } from '@/lib/data/types';
import { useStore } from './useStore';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { DEMO_MODE } from '@/lib/ui/demo';

const DEMO: { id: string; label: string; href: string }[] = [
  { id: DEMO_ACCOUNTS.resident, label: 'Resident', href: '/r' },
  { id: DEMO_ACCOUNTS.contractor, label: 'Contractor', href: '/op' },
  { id: DEMO_ACCOUNTS.volunteer, label: 'Volunteer', href: '/op' },
  { id: DEMO_ACCOUNTS.admin, label: 'Admin', href: '/admin' },
];

// On in local development by default; set NEXT_PUBLIC_DEMO_MODE=true on deployed demos.
const SHOW = DEMO_MODE;

/** Presenter menu to jump between demo accounts. Each tab keeps its own account. */
export function RoleSwitcher() {
  const store = useStore();
  const router = useRouter();
  const [me, setMe] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!store) return;
    const read = () => { store.whoami().then(setMe); };
    const first = setTimeout(read, 0);
    const off = store.subscribe('session', read); // auto sign-in, Reset, View as admin
    return () => { clearTimeout(first); off(); };
  }, [store]);
  if (!SHOW) return null;

  async function pick(id: string, href: string) {
    if (!store) return;
    try {
      setMe(await store.signInAs(id));
      setError(null);
      router.push(href);
    } catch {
      setError('Reset the demo first to load the demo accounts.');
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <label className="label" htmlFor="role-switcher">Demo · view as</label>
      <select
        id="role-switcher"
        className="h-11 rounded-lg border border-rule bg-card px-3 text-sm"
        value={DEMO.find((d) => d.id === me?.id)?.id ?? (me?.live && me.role === 'resident' ? DEMO_ACCOUNTS.resident : '')}
        onChange={(e) => { const d = DEMO.find((x) => x.id === e.target.value); if (d) pick(d.id, d.href); }}
      >
        <option value="" disabled>Choose a role</option>
        {DEMO.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
      </select>
      {error && <p role="alert" className="text-sm text-ink"><span aria-hidden="true">⚠︎ </span>Problem: {error}</p>}
    </div>
  );
}
