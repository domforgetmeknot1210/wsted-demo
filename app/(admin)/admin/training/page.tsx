'use client';
// Training photos: the team's own photos of waste, measured and rated by two people, for testing the AI photo check.
// They have a table and file storage of their own, so nothing here reaches the map, the counts or the daily clean-up.
import { useCallback, useEffect, useState } from 'react';
import { LoadFailed } from '@/components/admin/LoadFailed';
import { AddSpot } from '@/components/admin/training/AddSpot';
import { Downloads } from '@/components/admin/training/Downloads';
import { SpotDetail } from '@/components/admin/training/SpotDetail';
import { pct } from '@/components/admin/helpers';
import { formatAgo } from '@/components/resident/helpers';
import { CameraIcon, PhotoButton } from '@/components/resident/PhotoButton';
import { BigTitle, BTN_PRIMARY, CARD, FOCUS, NAV_SPACE } from '@/components/resident/ui';
import { useStore } from '@/components/useStore';
import type { TrainingRow } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { raterAgreement, trainingGoals } from '@/lib/rules/training';
import { CLEANING_WORDS, SIZE_WORDS, TRAINING_KIND_WORDS, TRAINING_PLACE_WORDS } from '@/lib/ui/status';

const { from, to } = RULES.training.goals.nearLine;
const ALSO_WORDS = { nearLine: `${from} to ${to} inches wide`, dark: 'After dark', wet: 'Wet ground' };
const TOTAL = Object.values(RULES.training.goals.kind).reduce((a, b) => a + b, 0);

function Goals({ title, rows }: { title: string; rows: { label: string; have: number; goal: number }[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 text-sm tabular-nums">
        {rows.map((r) => <div key={r.label} className="contents"><dt className="text-quiet">{r.label}</dt><dd>{r.have} of {r.goal}</dd></div>)}
      </dl>
    </div>
  );
}

function Rows({ title, rows, now, onOpen }: { title: string; rows: TrainingRow[]; now: string; onOpen: (r: TrainingRow) => void }) {
  if (!rows.length) return null;
  return (
    <section aria-label={title} className={`${CARD} p-[18px]`}>
      <h2 className="mb-1 text-[17px] font-semibold tracking-tight">{title} <span className="text-quiet">{rows.length}</span></h2>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r)} className={`flex min-h-[52px] w-full items-center justify-between gap-3 border-t border-rule text-left text-[15px] ${FOCUS}`}>
              <span className="font-semibold">{r.answer && r.answer.size !== 'unsure' ? `${SIZE_WORDS[r.answer.size]}, ` : ''}{r.kind === 'waste' && r.place ? TRAINING_PLACE_WORDS[r.place] : TRAINING_KIND_WORDS[r.kind]}</span>
              <span className="shrink-0 text-sm text-quiet">{r.by}, {formatAgo(r.takenAt, now)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function TrainingPage() {
  const store = useStore();
  const [rows, setRows] = useState<TrainingRow[] | null>(null);
  const [now, setNow] = useState('');
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState<File | null>(null);
  const [open, setOpen] = useState<TrainingRow | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    try { const r = await store.listTraining(); setNow(new Date().toISOString()); setRows(r); setFailed(false); } catch { setFailed(true); }
  }, [store]);
  useEffect(() => { const first = setTimeout(load, 0); return () => clearTimeout(first); }, [load]);

  function done() { setAdding(null); setOpen(null); setSaved(true); window.scrollTo(0, 0); load(); }

  if (failed && !rows) return <main className="mx-auto w-full max-w-md px-5 py-6"><LoadFailed onRetry={load} /></main>;
  const main = `mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-5 pt-4 ${NAV_SPACE} lg:pb-10`;
  if (store && adding) return <main className={main}><BigTitle>New spot</BigTitle><AddSpot store={store} first={adding} onDone={done} onCancel={() => setAdding(null)} /></main>;
  if (store && open) return <main className={main}><BigTitle>{open.state === 'second' ? 'Second rating' : open.state === 'differ' ? 'Talk it through' : 'Training photo'}</BigTitle><SpotDetail store={store} row={open} onDone={done} onBack={() => setOpen(null)} /></main>;

  const by = (state: TrainingRow['state']) => (rows ?? []).filter((r) => r.state === state);
  const settled = by('settled');
  const goals = trainingGoals(rows ?? []);
  const agreed = raterAgreement(rows ?? []);
  const show = (r: TrainingRow) => { setSaved(false); setOpen(r); window.scrollTo(0, 0); };

  return (
    <main className={main}>
      <BigTitle second={rows && `${settled.length} of ${TOTAL} settled`}>Training photos</BigTitle>
      <p className="text-sm text-quiet">Photos our team takes to test the AI photo check. They never reach the map or the counts. Stay on public ground, and keep faces, license plates and house numbers out.</p>
      {saved && <p role="status" className="text-sm font-semibold">Saved.</p>}
      <PhotoButton className={BTN_PRIMARY} onPhoto={(f) => { setSaved(false); setAdding(f); }}><CameraIcon />Take a plain photo</PhotoButton>
      {!rows && <p className="py-6 text-quiet">Loading…</p>}
      {rows && (
        <>
          <Rows title="Needs a second rating" rows={by('second')} now={now} onOpen={show} />
          <Rows title="Talk it through" rows={by('differ')} now={now} onOpen={show} />
          <section aria-label="Progress" className={`${CARD} flex flex-col gap-4 p-[18px]`}>
            <h2 className="text-[17px] font-semibold tracking-tight">Progress</h2>
            <Goals title="Photos" rows={goals.kind.map((g) => ({ ...g, label: TRAINING_KIND_WORDS[g.key] }))} />
            <Goals title="Size" rows={goals.size.map((g) => ({ ...g, label: SIZE_WORDS[g.key] }))} />
            <Goals title="Cleaning" rows={goals.cleaning.map((g) => ({ ...g, label: CLEANING_WORDS[g.key] }))} />
            <Goals title="Place" rows={goals.place.map((g) => ({ ...g, label: TRAINING_PLACE_WORDS[g.key] }))} />
            <Goals title="Also" rows={goals.also.map((g) => ({ ...g, label: ALSO_WORDS[g.key] }))} />
            {agreed && <p className="text-sm">Before talking, two raters agreed on size {pct(agreed.size)} of the time and on cleaning {pct(agreed.cleaning)}, over {agreed.spots} {agreed.spots === 1 ? 'spot' : 'spots'}.</p>}
          </section>
          <Rows title="Settled" rows={settled} now={now} onOpen={show} />
          {store && rows.length > 0 && <Downloads store={store} rows={rows} onChanged={load} />}
        </>
      )}
    </main>
  );
}
