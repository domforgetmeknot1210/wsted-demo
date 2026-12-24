'use client';
import { useState } from 'react';

/** Shown when data did not arrive. Says so, and offers another try: an empty screen here would look like an empty demo. */
export function LoadFailed({ onRetry }: { onRetry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div role="alert" className="flex max-w-xl flex-col gap-3 rounded-[28px] bg-card p-6">
      <p className="text-2xl font-bold tracking-[-0.04em]">The data didn’t load.</p>
      <p className="text-quiet">Nothing is lost. Check your connection, then try again.</p>
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); await onRetry(); setBusy(false); }} className="h-[50px] w-fit rounded-full bg-action px-6 font-semibold text-on-action disabled:opacity-40">{busy ? 'Trying…' : 'Try again'}</button>
    </div>
  );
}
