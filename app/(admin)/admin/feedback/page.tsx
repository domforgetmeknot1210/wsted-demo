'use client';
// What neighbors wrote in the Feedback form, newest first. New ones lead; done ones stay until someone deletes them.
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { LoadFailed } from '@/components/admin/LoadFailed';
import { formatAgo } from '@/components/resident/helpers';
import { BigTitle, CARD, FOCUS, NAV_SPACE } from '@/components/resident/ui';
import { useStore } from '@/components/useStore';
import type { FeedbackRow } from '@/lib/data/types';
import { feedbackLabel } from '@/lib/rules/feedback';

const BTN = `h-11 flex-1 rounded-full px-4 text-sm font-semibold disabled:opacity-40 ${FOCUS}`;

export default function AdminFeedback() {
  const store = useStore();
  const [rows, setRows] = useState<FeedbackRow[] | null>(null);
  const [now, setNow] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<FeedbackRow | null>(null);

  const load = useCallback(async () => {
    if (!store) return;
    try { const r = await store.listFeedback(); setNow(new Date().toISOString()); setRows(r); setFailed(false); } catch { setFailed(true); }
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('feedback', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  async function run(what: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await what(); await load(); } catch { setError('Couldn’t save. Check your signal, then try again.'); }
    setBusy(false);
  }

  if (failed && !rows) return <main className="mx-auto w-full max-w-md px-5 py-6"><LoadFailed onRetry={load} /></main>;
  const fresh = rows?.filter((r) => !r.doneAt) ?? [];
  const done = rows?.filter((r) => r.doneAt) ?? [];

  return (
    <main className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-5 pt-4 ${NAV_SPACE} lg:pb-10`}>
      <BigTitle second={rows && <span>{fresh.length} new</span>}>Feedback</BigTitle>
      {error && <p role="alert" className="rounded-2xl border border-ink bg-card px-4 py-3 text-sm">Problem: {error}</p>}
      {!rows && <p className="py-6 text-quiet">Loading…</p>}
      {rows?.length === 0 && (
        <div className={`${CARD} p-5`}>
          <p className="text-[17px] font-semibold tracking-tight">No feedback yet.</p>
          <p className="text-sm text-quiet">Comments land here as soon as a neighbor sends one.</p>
        </div>
      )}
      <ul className="flex flex-col gap-3">
        {[...fresh, ...done].map((f) => (
          <li key={f.id} className={`${CARD} flex flex-col gap-1.5 p-[18px]`}>
            <h2 className="text-[17px] font-semibold tracking-tight">{feedbackLabel(f.kind)}</h2>
            <p className="whitespace-pre-wrap break-words">{f.text}</p>
            <p className="text-sm text-quiet">{f.from}, {formatAgo(f.at, now)}. <span className={f.doneAt ? '' : 'font-semibold text-ink'}>{f.doneAt ? 'Done' : 'New'}</span></p>
            {store && (
              <div className="mt-2 flex gap-2.5">
                <button type="button" disabled={busy} onClick={() => run(() => store.markFeedbackDone(f.id, !f.doneAt))} className={`${BTN} ${f.doneAt ? 'bg-[#E6E6EA]' : 'bg-ink text-card'}`}>{f.doneAt ? 'Mark as new' : 'Mark done'}</button>
                <button type="button" disabled={busy} onClick={() => setDeleting(f)} className={`${BTN} bg-[#E6E6EA]`}>Delete</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {deleting && store && (
        <ConfirmDialog title="Delete this comment?" confirmLabel="Delete" onClose={() => setDeleting(null)} onConfirm={() => { const id = deleting.id; setDeleting(null); run(() => store.deleteFeedback(id)); }}>
          It goes for good, for everyone on the team.
        </ConfirmDialog>
      )}
    </main>
  );
}
