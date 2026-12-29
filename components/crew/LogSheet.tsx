'use client';
// Chalk the number, take one photo, and it sends by itself with the place and time. Then the next number appears.
import { useEffect, useRef, useState } from 'react';
import { CameraIcon, PhotoButton } from '@/components/resident/PhotoButton';
import { BTN_PRIMARY, BTN_SECONDARY, ErrorNote, FOCUS } from '@/components/resident/ui';
import { withRetry } from '@/components/resident/helpers';
import type { DataStore } from '@/lib/data/DataStore';
import type { Point } from '@/lib/data/types';
import { hereNow } from '@/lib/ui/hereNow';
import { crewError, NO_PLACE, PLACE_HINT, stillToSend } from './words';

/** A photo waiting to be saved: its number and place are fixed when it is taken, so trying again changes nothing. */
interface Waiting { file: File; spotNumber: number; point?: Point; requestId: string; roundId?: string }

export function LogSheet({ store, takenBy, onWaiting, roundId, number, failed, place, here, pinned, demo, onSaved }: {
  store: DataStore;
  /** A number Clean has chalked and not sent yet. */
  takenBy: number | null; onWaiting: (n: number | null) => void;
  /** `failed`: the last load didn't come through. `place`: whether the phone knows where it is. */
  /** The round this person has open: the photo joins its building, even when it is sent after Finish. */
  roundId?: string;
  number: number | null; failed: boolean; place: keyof typeof PLACE_HINT; here: Point | null; pinned: boolean; demo: boolean; onSaved: () => Promise<void> | void;
}) {
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<number | null>(null);
  const latest = useRef(here);
  useEffect(() => { latest.current = here; }, [here]);
  const unsent = waiting?.spotNumber ?? null;
  useEffect(() => onWaiting(unsent), [onWaiting, unsent]);
  const blocked = !waiting && takenBy !== null;

  async function send(w: Waiting) {
    setWaiting(w); setBusy(true); setError(null); setLast(null);
    try {
      // Where the phone is at this moment; the last known place, or the pin, if it can't say.
      const point = w.point ?? (pinned ? latest.current : await hereNow() ?? latest.current);
      if (!point) { setError(NO_PLACE); return; }
      const ready = { ...w, point };
      setWaiting(ready);
      await withRetry(() => store.logSpot({ photo: ready.file, point, spotNumber: ready.spotNumber, requestId: ready.requestId, roundId: ready.roundId, ...(demo ? { test: true } : {}) }));
      setWaiting(null); setLast(w.spotNumber);
      await onSaved();
    } catch (e) {
      setError(crewError(e));
      if (['number_taken', 'bad_photo', 'outside_area'].includes((e as { code?: string }).code ?? '')) { setWaiting(null); await onSaved(); }
    } finally { setBusy(false); }
  }

  const shown = waiting?.spotNumber ?? number;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-quiet">{busy ? 'Sending' : waiting ? 'Not sent yet' : 'Next number'}</p>
          <p className="text-[76px] font-bold leading-[0.9] tracking-[-0.05em] tabular-nums">{shown ?? '…'}</p>
        </div>
        <p role="status" className="pb-1 text-right text-sm font-semibold">{last !== null && <>Number {last} logged <span aria-hidden="true">✓</span></>}</p>
      </div>
      {blocked && <ErrorNote>{stillToSend(takenBy, 'Clean')}</ErrorNote>}
      <p className="text-sm text-quiet">Chalk a ring around the waste with this number beside it. Get the waste, the ring and the number in one photo.</p>
      {!error && (pinned || PLACE_HINT[place]) && <p role="status" className="text-sm font-semibold">{pinned ? 'Using the place you tapped on the map.' : PLACE_HINT[place]}</p>}
      {error && <ErrorNote>{error}</ErrorNote>}
      {waiting && !busy ? (
        <div className="flex gap-2.5">
          <button type="button" onClick={() => { setWaiting(null); setError(null); }} className={`${BTN_SECONDARY} ${FOCUS} h-[58px]`}>Discard</button>
          <button type="button" onClick={() => send(waiting)} className={`${BTN_PRIMARY} ${FOCUS}`}>Send again</button>
        </div>
      ) : busy || blocked || number === null ? <div className={`${BTN_PRIMARY} opacity-40`}>{busy ? 'Sending…' : blocked ? 'Take photo' : failed ? 'No number yet' : 'Loading…'}</div>
        : <PhotoButton className={BTN_PRIMARY} onPhoto={(file) => send({ file, spotNumber: number, requestId: crypto.randomUUID(), roundId })}><CameraIcon />Take photo</PhotoButton>}
    </div>
  );
}
