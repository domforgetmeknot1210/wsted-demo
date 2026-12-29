'use client';
// One spot for the training set: a plain photo, a second one with the size plate, the measurements and a first rating.
// Everything stays on the screen until the save has worked, so a weak signal loses nothing.
import { useState } from 'react';
import { COMMON_ERRORS, errorText } from '@/components/admin/helpers';
import { PhotoButton } from '@/components/resident/PhotoButton';
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { TrainingAnswer, TrainingKind, TrainingMarker, TrainingPlace } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { cleanAnswer, cleanInitials, cleanTrainingDetails, TRAINING_KINDS, TRAINING_PLACES } from '@/lib/rules/training';
import { savedInitials, saveInitials } from '@/lib/ui/initials';
import { TRAINING_KIND_WORDS, TRAINING_PLACE_WORDS } from '@/lib/ui/status';
import { AnswerFields, Choice, Initials, INPUT, LocalPhoto, Toggle } from './fields';

const PLATE = `${RULES.training.plateHoleInches}-inch plate`;
const ERRORS = { ...COMMON_ERRORS, bad_training: 'Something is missing. Check the measurements and both ratings.', not_implemented: 'Previews don’t save training photos. Use the live app.' };

export function AddSpot({ store, first, onDone, onCancel }: { store: DataStore; first: File; onDone: () => void; onCancel: () => void }) {
  const [plain, setPlain] = useState<File>(first);
  const [markerPhoto, setMarkerPhoto] = useState<File | null>(null);
  const [marker, setMarker] = useState<TrainingMarker>('plate');
  const [kind, setKind] = useState<TrainingKind>('waste');
  const [place, setPlace] = useState<TrainingPlace>();
  const [inches, setInches] = useState('');
  const [pieces, setPieces] = useState('');
  const [wet, setWet] = useState(false);
  const [dark, setDark] = useState(false);
  const [answer, setAnswer] = useState<Partial<TrainingAnswer>>({});
  const [by, setBy] = useState(savedInitials);
  const [requestId] = useState(() => crypto.randomUUID()); // one per spot, so trying again never saves it twice
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const waste = kind === 'waste';
  const details = cleanTrainingDetails({ kind, place, wet, dark, inches: inches.trim() ? Number(inches) : undefined, pieces: pieces.trim() ? Number(pieces) : undefined, marker: waste && markerPhoto ? marker : undefined });
  const rated = cleanAnswer(answer);
  const initials = cleanInitials(by);
  const ready = !!details && !!initials && (!waste || !!rated);

  async function save() {
    if (!details || !initials) return;
    setBusy(true); setError(null);
    try {
      await store.addTraining({ ...details, plain, ...(details.marker && markerPhoto ? { markerPhoto } : {}), by: initials, ...(waste && rated ? { answer: rated } : {}), requestId });
      saveInitials(initials);
      onDone();
    } catch (e) {
      setError(errorText(e, ERRORS, 'It didn’t save. Your photos are still here. Check your signal, then try again.'));
      setBusy(false);
    }
  }

  return (
    <form className={`${CARD} flex flex-col gap-5 p-[18px]`} onSubmit={(e) => { e.preventDefault(); if (ready && !busy) save(); }}>
      <LocalPhoto blob={plain} alt="Plain photo" />
      <PhotoButton className={BTN_SECONDARY} onPhoto={setPlain}>Retake plain photo</PhotoButton>
      <Choice legend="What it shows" value={kind} onChange={setKind} options={TRAINING_KINDS.map((k) => [k, TRAINING_KIND_WORDS[k]])} />
      {waste && (
        <>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold">Second photo, with something to show size</p>
            <p className="text-sm text-quiet">Set the {PLATE} around the waste, or flat beside it, and stand in the same place. If the plate can’t lie flat, use your shoe.</p>
            {markerPhoto && <LocalPhoto blob={markerPhoto} alt="Photo with the size marker" />}
            <PhotoButton className={BTN_SECONDARY} onPhoto={setMarkerPhoto}>{markerPhoto ? 'Retake second photo' : 'Take second photo'}</PhotoButton>
            {markerPhoto && <Choice legend="In the second photo" value={marker} onChange={setMarker} options={[['plate', PLATE], ['shoe', 'My shoe']]} />}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-2 text-sm font-semibold">Widest point, inches
              <input type="number" inputMode="decimal" min={0.25} max={RULES.training.maxInches} step="any" value={inches} onChange={(e) => setInches(e.target.value)} className={`${INPUT} font-normal`} />
            </label>
            <label className="flex flex-col gap-2 text-sm font-semibold">Pieces
              <input type="number" inputMode="numeric" min={1} max={RULES.training.maxPieces} step={1} value={pieces} onChange={(e) => setPieces(e.target.value)} className={`${INPUT} font-normal`} />
            </label>
          </div>
          <AnswerFields value={answer} onChange={setAnswer} />
        </>
      )}
      <Choice legend={waste ? 'Kind of place' : 'Kind of place, if you like'} value={place} onChange={setPlace} options={TRAINING_PLACES.map((p) => [p, TRAINING_PLACE_WORDS[p]])} />
      <div className="flex gap-6">
        <Toggle label="Wet ground" on={wet} onChange={setWet} />
        <Toggle label="After dark" on={dark} onChange={setDark} />
      </div>
      <Initials value={by} onChange={setBy} />
      {error && <p role="alert" className="rounded-2xl border border-ink px-4 py-3 text-sm">Problem: {error}</p>}
      {!ready && <p className="text-sm text-quiet">{waste ? 'Fill in the width, pieces, both ratings, the place and your initials to save.' : 'Add your initials to save.'}</p>}
      <button type="submit" disabled={!ready || busy} className={`${BTN_PRIMARY} ${FOCUS}`}>{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" onClick={onCancel} disabled={busy} className={`${BTN_SECONDARY} ${FOCUS}`}>Discard</button>
    </form>
  );
}
