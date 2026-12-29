'use client';
// Under the Log and Clean switch: pick a building and press Start, press Finish on leaving. The round belongs to the
// person, so it is still open after the phone is locked or the page is loaded again.
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { formatDuration, withRetry } from '@/components/resident/helpers';
import { FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { CrewRounds } from '@/lib/data/types';
import { roundIsStale, roundMinutes } from '@/lib/rules/rounds';

const BUTTON = `h-11 shrink-0 rounded-full bg-ink px-5 font-semibold text-card disabled:opacity-40 ${FOCUS}`;
const words = (minutes: number) => (minutes < 1 ? 'less than a minute' : formatDuration(Math.round(minutes)));

export function RoundBar({ store, rounds, onChange }: { store: DataStore; rounds: CrewRounds; onChange: () => Promise<void> | void }) {
  const [picked, setPicked] = useState('');
  const [busy, setBusy] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => { const t = setInterval(() => setNow(new Date().toISOString()), 20_000); return () => clearInterval(t); }, []);

  const { buildings, open } = rounds;
  const nameOf = (id: string) => buildings.find((b) => b.id === id)?.name ?? 'a building';

  async function run(work: () => Promise<string | null>) {
    setFinishing(false); setBusy(true); setNote(null);
    try { setNote(await withRetry(work)); await onChange(); } catch { setNote('That didn’t save. Check your signal, then press it again.'); }
    setNow(new Date().toISOString()); setBusy(false);
  }
  const start = () => run(async () => { await store.startRound(picked); return null; });
  const finish = () => run(async () => {
    const done = await store.finishRound();
    const minutes = done && roundMinutes(done);
    return minutes === null ? 'Round closed.' : `Saved: ${words(minutes)} at ${nameOf(done!.buildingId)}.`;
  });

  if (!open && !buildings.length) return null;
  const stale = !!open && roundIsStale(open, now);
  return (
    <section aria-label="Round" className="frost flex flex-col gap-1 rounded-3xl py-2 pl-4 pr-2">
      <div className="flex items-center gap-2.5">
        {open ? (
          <>
            <p className="min-w-0 flex-1 leading-tight">
              <span className="block truncate font-semibold tracking-tight">{nameOf(open.buildingId)}</span>
              <span className="block text-sm text-quiet">{stale ? 'Left open. New spots don’t join it.' : `${words(Math.max(0, (Date.parse(now) - Date.parse(open.startedAt)) / 60_000))} so far`}</span>
            </p>
            <button type="button" disabled={busy} onClick={() => (stale ? finish() : setFinishing(true))} className={BUTTON}>{busy ? 'Saving…' : stale ? 'Close it' : 'Finish'}</button>
          </>
        ) : (
          <>
            <select aria-label="Building for this round" value={picked} onChange={(e) => setPicked(e.target.value)} className={`h-11 min-w-0 flex-1 bg-transparent text-base font-semibold ${FOCUS}`}>
              <option value="">Pick a building</option>
              {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <button type="button" disabled={busy || !picked} onClick={start} className={BUTTON}>{busy ? 'Saving…' : 'Start'}</button>
          </>
        )}
      </div>
      <p role="status" className="text-sm font-semibold empty:hidden">{note}</p>
      {finishing && open && <ConfirmDialog title="Finish this round?" confirmLabel="Finish" onClose={() => setFinishing(false)} onConfirm={finish}>Your time at {nameOf(open.buildingId)} is saved. Spots you log after this don’t join it.</ConfirmDialog>}
    </section>
  );
}
