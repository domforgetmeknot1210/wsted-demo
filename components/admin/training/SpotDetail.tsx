'use client';
// One saved spot: rate it second, settle two different ratings, or just look. Deleting is here too.
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { COMMON_ERRORS, errorText } from '@/components/admin/helpers';
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { TrainingAnswer, TrainingRow } from '@/lib/data/types';
import { cleanAnswer, cleanInitials } from '@/lib/rules/training';
import { savedInitials, saveInitials } from '@/lib/ui/initials';
import { TRAINING_KIND_WORDS, TRAINING_PLACE_WORDS } from '@/lib/ui/status';
import { AnswerFields, answerWords, Initials, PREVIEW_ERROR, SavedPhotos } from './fields';

const ERRORS = {
  ...COMMON_ERRORS, ...PREVIEW_ERROR,
  same_rater: 'You rated this one first. Someone else has to rate it now.',
  conflict: 'Someone just rated this one. Go back to see it.',
};

export function SpotDetail({ store, row, onDone, onBack }: { store: DataStore; row: TrainingRow; onDone: () => void; onBack: () => void }) {
  const [answer, setAnswer] = useState<Partial<TrainingAnswer>>({});
  const [by, setBy] = useState(savedInitials);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const rated = cleanAnswer(answer);
  const initials = cleanInitials(by);
  const second = row.state === 'second';

  async function run(what: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await what(); onDone(); } catch (e) {
      setError(errorText(e, ERRORS, 'Couldn’t save. Check your signal, then try again.'));
      setBusy(false);
    }
  }
  function save() {
    if (!rated) return;
    if (!second) { run(() => store.settleTraining(row.id, rated)); return; }
    if (initials) run(async () => { await store.rateTraining(row.id, initials, rated); saveInitials(initials); });
  }

  const facts = [
    TRAINING_KIND_WORDS[row.kind],
    row.place && TRAINING_PLACE_WORDS[row.place],
    row.inches !== undefined && `${row.inches} in wide`,
    row.pieces !== undefined && `${row.pieces} ${row.pieces === 1 ? 'piece' : 'pieces'}`,
    row.wet && 'Wet ground', row.dark && 'After dark',
  ].filter(Boolean).join(', ');

  return (
    <section aria-label="Training photo" className={`${CARD} flex flex-col gap-5 p-[18px]`}>
      <SavedPhotos store={store} id={row.id} />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{facts}</p>
        <p className="text-sm text-quiet">Taken by {row.by}{row.set && `. In the ${row.set} set`}</p>
        {row.ratings.map((r) => <p key={r.by} className="text-sm">{r.by}: {answerWords(r)}</p>)}
        {row.answer && <p className="text-sm font-semibold">Settled: {answerWords(row.answer)}</p>}
        {second && <p className="text-sm text-quiet">Rate it from the photos. The first rating and the measurements show once yours is in.</p>}
        {row.state === 'differ' && <p className="text-sm text-quiet">Talk it through and save one answer. The tape measure settles small or medium.</p>}
      </div>
      {row.state !== 'settled' && (
        <>
          <AnswerFields value={answer} onChange={setAnswer} />
          {second && <Initials value={by} onChange={setBy} />}
          <button type="button" disabled={!rated || (second && !initials) || busy} onClick={save} className={`${BTN_PRIMARY} ${FOCUS}`}>{second ? 'Save my rating' : 'Save the answer'}</button>
        </>
      )}
      {error && <p role="alert" className="rounded-2xl border border-ink px-4 py-3 text-sm">Problem: {error}</p>}
      <div className="flex gap-2.5">
        <button type="button" onClick={onBack} disabled={busy} className={`${BTN_SECONDARY} ${FOCUS}`}>Back</button>
        <button type="button" onClick={() => setDeleting(true)} disabled={busy} className={`${BTN_SECONDARY} ${FOCUS}`}>Delete</button>
      </div>
      {deleting && (
        <ConfirmDialog title="Delete this spot?" confirmLabel="Delete" onClose={() => setDeleting(false)} onConfirm={() => { setDeleting(false); run(() => store.deleteTraining(row.id)); }}>
          Its photos and ratings go for good, for everyone on the team.
        </ConfirmDialog>
      )}
    </section>
  );
}
