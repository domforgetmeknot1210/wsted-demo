'use client';
import { useEffect, useRef, useState } from 'react';
import type { DataStore } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';

/** Asks for the admin (team) passcode. The server checks it; nothing typed here is kept on the phone. Mount it to open it. */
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
    <dialog ref={dialog} onClose={onClose} aria-labelledby="passcode-title" className="m-auto w-[min(24rem,calc(100vw-2.5rem))] rounded-[34px] bg-card p-6 text-left text-ink backdrop:bg-ink/40">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <h2 id="passcode-title" className="text-[26px] font-bold leading-tight tracking-[-0.04em]">Admin passcode</h2>
        <p className="text-sm text-quiet">Logging waste never needs one. This phone then stays open for 4 hours.</p>
        <label htmlFor="team-passcode" className="text-sm font-semibold">Passcode</label>
        <input id="team-passcode" type="password" autoComplete="off" autoFocus value={value} onChange={(e) => setValue(e.target.value)}
          aria-invalid={!!error} aria-describedby={error ? 'passcode-error' : undefined}
          className="h-[50px] rounded-2xl border border-quiet bg-card px-4 text-base" />
        {error && <p id="passcode-error" role="alert" className="text-sm"><span aria-hidden="true">⚠︎ </span>{error}</p>}
        <div className="mt-1 flex gap-2.5">
          <button type="button" onClick={() => dialog.current?.close()} className="h-[50px] flex-1 rounded-full bg-ink/10 font-semibold">Cancel</button>
          <button type="submit" disabled={busy || !value.trim()} className="h-[50px] flex-1 rounded-full bg-action font-semibold text-on-action disabled:opacity-40">{busy ? 'Checking…' : 'Open admin'}</button>
        </div>
      </form>
    </dialog>
  );
}
