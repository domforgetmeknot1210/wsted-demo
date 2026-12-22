'use client';
import { useEffect, useRef, useState } from 'react';
import type { DataStore } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';

/** Asks for the team passcode. The server checks it; nothing typed here is kept on the phone. Mount it to open it. */
export function PasscodeDialog({ store, onUnlocked, onClose }: { store: DataStore; onUnlocked: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      await store.unlockTeam(value);
      onUnlocked();
    } catch (err) {
      setError(err instanceof DataError ? err.message : 'Something went wrong. Try again.');
      setValue('');
    }
    setBusy(false);
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="passcode-title" className="m-auto w-[min(24rem,calc(100vw-2.5rem))] rounded-xl border border-ink bg-card p-5 text-left text-ink backdrop:bg-ink/50">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <h2 id="passcode-title" className="text-lg font-semibold">Team passcode</h2>
        <p className="text-sm text-quiet">Crew, volunteer and admin views are for the WSTED team. Reporting never needs a passcode.</p>
        <label htmlFor="team-passcode" className="text-sm font-semibold">Passcode</label>
        <input id="team-passcode" type="password" autoComplete="off" autoFocus value={value} onChange={(e) => setValue(e.target.value)}
          aria-invalid={!!error} aria-describedby={error ? 'passcode-error' : undefined}
          className="h-11 rounded-lg border border-ink bg-card px-3 text-base" />
        {error && <p id="passcode-error" role="alert" className="text-sm"><span aria-hidden="true">⚠︎ </span>{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-lg border border-ink bg-card text-sm font-semibold">Cancel</button>
          <button type="submit" disabled={busy || !value.trim()} className="h-11 flex-1 rounded-lg border-2 border-action-edge bg-action text-sm font-semibold text-on-action disabled:opacity-40">{busy ? 'Checking…' : 'Unlock'}</button>
        </div>
      </form>
    </dialog>
  );
}
