'use client';
import { useState } from 'react';

/** Shown when data did not arrive. Says so, and offers another try: an empty screen here would look like an empty demo. */
export function LoadFailed({ onRetry }: { onRetry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div role="alert" className="flex max-w-xl flex-col gap-3 rounded-xl border border-ink bg-card p-6">
      <p className="text-lg font-semibold">The data didn’t load.</p>
      <p className="text-quiet">Nothing is lost. Check your connection, then try again.</p>
      <button type="button" disabled={busy} onClick={async () => { setBusy(true); await onRetry(); setBusy(false); }} className="h-11 w-fit rounded-lg border-2 border-action-edge bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-40">{busy ? 'Trying…' : 'Try again'}</button>
    </div>
  );
}
