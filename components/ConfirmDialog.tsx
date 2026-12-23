'use client';
import { useEffect, useRef } from 'react';

/** Asks before something that cannot be undone. Cancel has the focus, so a stray Enter does nothing. Mount it to open it. */
export function ConfirmDialog({ title, children, confirmLabel, onConfirm, onClose }: {
  title: string; children: React.ReactNode; confirmLabel: string; onConfirm: () => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); cancel.current?.focus(); }, []);

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="confirm-title" aria-describedby="confirm-text" className="m-auto w-[min(24rem,calc(100vw-2.5rem))] rounded-xl border border-ink bg-card p-5 text-left text-ink backdrop:bg-ink/50">
      <div className="flex flex-col gap-3">
        <h2 id="confirm-title" className="text-lg font-semibold">{title}</h2>
        <p id="confirm-text" className="text-sm text-quiet">{children}</p>
        <div className="flex gap-2">
          <button ref={cancel} type="button" onClick={onClose} className="h-11 flex-1 rounded-lg border border-ink bg-card text-sm font-semibold">Cancel</button>
          <button type="button" onClick={onConfirm} className="h-11 flex-1 rounded-lg border-2 border-action-edge bg-action text-sm font-semibold text-on-action">{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
