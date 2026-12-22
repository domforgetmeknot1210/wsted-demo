'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DataStore } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { PasscodeDialog } from './PasscodeDialog';

/** The small lock on the map: the only way to the admin side. The server asks for the passcode, once per phone for 12 hours. */
export function AdminButton({ store }: { store: DataStore | null }) {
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
    <div className="flex items-center gap-2">
      {error && <p role="alert" className="max-w-44 text-right text-xs">{error}</p>}
      <button type="button" onClick={open} disabled={!store} aria-label="Admin" className="flex size-11 shrink-0 items-center justify-center rounded-full border border-ink text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
      </button>
      {asking && store && <PasscodeDialog store={store} onClose={() => setAsking(false)} onUnlocked={() => { setAsking(false); open(); }} />}
    </div>
  );
}
