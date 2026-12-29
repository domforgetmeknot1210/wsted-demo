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
    <dialog ref={dialog} onClose={onClose} aria-labelledby="confirm-title" aria-describedby="confirm-text" className="m-auto w-[min(24rem,calc(100vw-2.5rem))] rounded-[34px] bg-card p-6 text-left text-ink backdrop:bg-ink/40">
      <div className="flex flex-col gap-3">
        <h2 id="confirm-title" className="text-[26px] font-bold leading-tight tracking-[-0.04em]">{title}</h2>
        <p id="confirm-text" className="text-sm text-quiet">{children}</p>
        <div className="mt-1 flex gap-2.5">
          <button ref={cancel} type="button" onClick={() => dialog.current?.close()} className="h-[50px] flex-1 rounded-full bg-ink/10 font-semibold">Cancel</button>
          <button type="button" onClick={onConfirm} className="h-[50px] flex-1 rounded-full bg-action font-semibold text-on-action">{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
