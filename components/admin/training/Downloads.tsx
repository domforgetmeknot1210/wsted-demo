'use client';
// Splitting the settled photos, and downloading each group as one zip with its answers. Photos are only read here and
// when a spot is opened, to keep the monthly data use small.
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { errorText } from '@/components/admin/helpers';
import { BTN_SECONDARY, CARD, FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { TrainingRow, TrainingSet } from '@/lib/data/types';
import { trainingCsv, trainingFile } from '@/lib/rules/training';
import { PREVIEW_ERROR } from './fields';
import { zip, type ZipEntry } from '@/lib/ui/zip';

const GROUPS: { set: TrainingSet | undefined; label: string; file: string }[] = [
  { set: undefined, label: 'Not split yet', file: 'not-split' },
  { set: 'tuning', label: 'Tuning set', file: 'tuning' },
  { set: 'final', label: 'Final set', file: 'final' },
];

async function pack(store: DataStore, rows: TrainingRow[], onStep: (n: number) => void): Promise<Blob> {
  const entries: ZipEntry[] = [{ name: 'answers.csv', bytes: new TextEncoder().encode(trainingCsv(rows)) }];
  for (const [i, r] of rows.entries()) {
    onStep(i + 1);
    for (const p of await store.getTrainingPhotos(r.id)) {
      if (!p.blob) throw new Error('missing photo');
      entries.push({ name: trainingFile(r.id, p.shot), bytes: new Uint8Array(await p.blob.arrayBuffer()) });
    }
  }
  return zip(entries);
}

export function Downloads({ store, rows, onChanged }: { store: DataStore; rows: TrainingRow[]; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<'split' | 'final' | null>(null);
  const free = rows.filter((r) => !r.set && r.state === 'settled').length;

  async function download(group: (typeof GROUPS)[number]) {
    const some = rows.filter((r) => r.set === group.set);
    setError(null);
    try {
      const blob = await pack(store, some, (n) => setBusy(`Getting ${n} of ${some.length}…`));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wsted-training-${group.file}-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { setError('The download stopped. Check your signal, then try again.'); }
    setBusy(null);
  }
  async function split() {
    setError(null); setBusy('Splitting…');
    try { await store.splitTraining(); await onChanged(); } catch (e) { setError(errorText(e, PREVIEW_ERROR, 'Couldn’t split them. Check your signal, then try again.')); }
    setBusy(null);
  }

  return (
    <section aria-label="Split and download" className={`${CARD} flex flex-col gap-3 p-[18px]`}>
      <h2 className="text-[17px] font-semibold tracking-tight">Split and download</h2>
      <p className="text-sm text-quiet">Splitting picks photos at random for the final score, across every rating. Save a copy after each outing: these photos have no other backup.</p>
      {free > 0 && <button type="button" disabled={!!busy} onClick={() => setAsking('split')} className={`${BTN_SECONDARY} ${FOCUS}`}>Split {free} settled</button>}
      {GROUPS.map((g) => {
        const n = rows.filter((r) => r.set === g.set).length;
        return n > 0 && (
          <button key={g.file} type="button" disabled={!!busy} onClick={() => (g.set === 'final' ? setAsking('final') : download(g))} className={`${BTN_SECONDARY} ${FOCUS}`}>Download {g.label.toLowerCase()} ({n})</button>
        );
      })}
      {busy && <p role="status" className="text-sm">{busy}</p>}
      {error && <p role="alert" className="text-sm">Problem: {error}</p>}
      {asking === 'split' && (
        <ConfirmDialog title={`Split ${free} settled?`} confirmLabel="Split" onClose={() => setAsking(null)} onConfirm={() => { setAsking(null); split(); }}>
          Do this once you have enough photos. A photo stays in its set for good.
        </ConfirmDialog>
      )}
      {asking === 'final' && (
        <ConfirmDialog title="Download the final set?" confirmLabel="Download" onClose={() => setAsking(null)} onConfirm={() => { setAsking(null); download(GROUPS[2]); }}>
          Use it for a backup or the final score only. If these photos are used for tuning, the score no longer counts.
        </ConfirmDialog>
      )}
    </section>
  );
}
