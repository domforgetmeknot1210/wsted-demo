'use client';
import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { DataStore } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { PasscodeDialog } from './PasscodeDialog';

/** The last row of the About page: the only link to the admin side. The server asks for the passcode, once per phone for 4 hours. */
export function AdminButton({ store, className, children }: { store: DataStore | null; className: string; children: ReactNode }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    if (!store) return;
    setError(null);
    try {
      await store.signInAs(DEMO_ACCOUNTS.admin);
      router.push('/admin');
    } catch (e) {
      if (e instanceof DataError && e.code === 'passcode_required') setAsking(true);
      else setError('Couldn’t open admin. Check your signal, then try again.');
    }
  }

  return (
    <>
      <button type="button" onClick={open} disabled={!store} className={className}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></svg>
        {children}
      </button>
      {error && <p role="alert" className="px-[18px] pb-4 text-sm">{error}</p>}
      {asking && store && <PasscodeDialog store={store} onClose={() => setAsking(false)} onUnlocked={() => { setAsking(false); open(); }} />}
    </>
  );
}
