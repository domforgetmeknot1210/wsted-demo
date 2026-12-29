'use client';
import { useState } from 'react';
import Link from 'next/link';
import { BigTitle, BTN_PRIMARY, BTN_SECONDARY, ErrorNote, FOCUS, PILL, TopBar } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';

/** A crew member's own code, once on each phone. */
export function CodeForm({ store, offline, onRetry, onSignedIn }: { store: DataStore; offline: boolean; onRetry: () => void; onSignedIn: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await store.enterCrewCode(code); onSignedIn(); } catch (x) { setError(x instanceof DataError ? x.message : 'Something went wrong. Try again.'); }
    setBusy(false);
  }
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <TopBar aside={<Link href="/r" className={`${PILL} ${FOCUS}`}>Map</Link>} />
      <form onSubmit={submit} className="flex flex-1 flex-col gap-3 px-5 pt-4">
        <BigTitle second="Sign in with your code">Crew</BigTitle>
        {offline ? (
          <>
            <ErrorNote>Couldn’t reach WSTED. Check your signal.</ErrorNote>
            <button type="button" onClick={onRetry} className={`${BTN_SECONDARY} ${FOCUS}`}>Try again</button>
          </>
        ) : (
          <>
            <label htmlFor="crew-code" className="mt-4 font-semibold">Your code</label>
            <input id="crew-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX" className={`h-14 rounded-2xl border border-quiet bg-card px-4 text-xl font-semibold uppercase tabular-nums placeholder:font-normal placeholder:text-quiet ${FOCUS}`} />
            <p className="text-sm text-quiet">An admin gives you one. This phone remembers it for 30 days.</p>
            {error && <ErrorNote>{error}</ErrorNote>}
            <button type="submit" disabled={busy || !code.trim()} className={`${BTN_PRIMARY} ${FOCUS} mt-auto`}>{busy ? 'Checking…' : 'Sign in'}</button>
          </>
        )}
      </form>
    </main>
  );
}
