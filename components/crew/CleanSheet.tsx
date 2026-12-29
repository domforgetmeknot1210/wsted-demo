'use client';
// Spots still on the street, nearest first. Open one to see its before photo, clean it, chalk the tick, take the after
// photo: that marks it cleaned, with this person's name.
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { BeforePhoto } from '@/components/admin/BeforePhoto';
import { CameraIcon, PhotoButton } from '@/components/resident/PhotoButton';
import { formatAgo, formatDistance, withRetry } from '@/components/resident/helpers';
import { BTN_PRIMARY, BTN_SECONDARY, ErrorNote, FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { ClosedReason, CrewSpot, Point } from '@/lib/data/types';
import { distanceM } from '@/lib/rules/geo';
import { hereNow } from '@/lib/ui/hereNow';
import { ratingWords } from '@/lib/ui/status';
import { crewError, NO_PLACE, stillToSend } from './words';

const CLOSE: { reason: ClosedReason; label: string; title: string; text: string }[] = [
  { reason: 'not_found', label: 'It’s gone', title: 'Is it gone?', text: 'The spot comes off the list and the map, and doesn’t count as cleaned.' },
  { reason: 'inaccessible', label: 'Can’t reach it', title: 'Can’t reach it?', text: 'The spot comes off the list and the map. An admin sees that it couldn’t be reached.' },
];
const SHOW = 30;
const SMALL = `h-12 rounded-full border border-ink bg-card px-4 text-sm font-semibold disabled:opacity-40 ${FOCUS}`;
/** `spotNumber` is set only when this clean gives the spot its number; `name` is what to call the spot either way. */
interface Waiting { tagId: string; file: File; name?: number; spotNumber?: number; point?: Point; far?: number; locationWrong?: boolean; roundId?: string }

const Number_ = ({ n, big = false }: { n?: number; big?: boolean }) => (
  <span className={`flex shrink-0 items-center justify-center rounded-full bg-ink px-2 font-bold tabular-nums text-card ${big ? 'h-14 min-w-14 text-2xl' : 'h-11 min-w-11 text-[17px]'}`}>
    <span className="sr-only">{n ? 'Number ' : 'No number yet'}</span>{n ?? <span aria-hidden="true">–</span>}
  </span>
);

export function CleanSheet({ store, takenBy, onWaiting, onUnsent, roundId, loaded, failed, spots, chosen, onChoose, number, here, now, zoneName, onSaved }: {
  store: DataStore;
  /** A number Log has chalked and not sent yet. */
  takenBy: number | null; onWaiting: (n: number | null) => void;
  /** Whether an after photo is still to send. */
  onUnsent: (yes: boolean) => void;
  /** The round this person has open: a spot with no building joins its building. */
  roundId?: string;
  /** `loaded`: the list has arrived at least once. `failed`: the last load didn't come through. */
  loaded: boolean; failed: boolean;
  spots: CrewSpot[]; chosen: string | null; onChoose: (id: string | null) => void; number: number | null; here: Point | null; now: string;
  zoneName: (id: string) => string; onSaved: () => Promise<void> | void;
}) {
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [asking, setAsking] = useState<(typeof CLOSE)[number] | null>(null);
  const spot = spots.find((s) => s.id === chosen);

  const unsent = waiting?.spotNumber ?? null; // only when this clean gives the spot its number
  useEffect(() => onWaiting(unsent), [onWaiting, unsent]);

  const held = waiting !== null;
  useEffect(() => onUnsent(held), [onUnsent, held]);

  // An after photo that hasn't been sent is kept, whatever is opened meanwhile. Only sending or discarding ends it.
  const open = (id: string | null) => { onChoose(id); setError(null); setDone(null); };
  const discard = () => { setWaiting(null); setError(null); };

  // Opening a spot, or going back to the list, starts at its heading, for the eye and for a screen reader.
  const heading = useRef<HTMLHeadingElement>(null);
  const shownId = spot?.id;
  const before = useRef(shownId);
  useEffect(() => { if (before.current !== shownId) { before.current = shownId; heading.current?.focus(); } }, [shownId]);

  async function save(w: Waiting) {
    setWaiting(w); setBusy(true); setError(null);
    try {
      const point = w.point ?? await hereNow() ?? here;
      if (!point) { setError(NO_PLACE); return; }
      setWaiting({ ...w, point });
      await withRetry(() => store.cleanSpot(w.tagId, { photo: w.file, point, spotNumber: w.spotNumber, locationWrong: w.locationWrong ?? false, roundId: w.roundId }));
      setWaiting(null); open(null); setDone('Marked cleaned');
      await onSaved();
    } catch (e) {
      const { code, detail } = e as { code?: string; detail?: { distanceM?: number } };
      if (code === 'too_far') { setWaiting({ ...w, far: detail?.distanceM }); return; } // the place is asked for again next time
      setError(crewError(e));
      if (['number_taken', 'bad_photo', 'bad_transition'].includes(code ?? '')) { setWaiting(null); await onSaved(); }
    } finally { setBusy(false); }
  }

  async function close(reason: ClosedReason) {
    if (!spot) return;
    setAsking(null); setBusy(true); setError(null);
    try { await withRetry(() => store.closeSpot(spot.id, reason)); discard(); open(null); setDone('Taken off the list'); await onSaved(); } catch (e) { setError(crewError(e)); }
    setBusy(false);
  }

  const where = (s: CrewSpot) => [here && formatDistance(distanceM(here, s.point)), zoneName(s.zoneId)].filter(Boolean).join(' · ');
  const about = (s: CrewSpot) => `Logged ${formatAgo(s.createdAt, now)}${s.loggedBy ? ` by ${s.loggedBy}` : ' by a neighbor'}`;

  // Another spot's after photo is still on this phone: it goes first, or a new one would take its place.
  const other = waiting && waiting.tagId !== spot?.id ? waiting : null;
  const otherSpot = other && spots.find((s) => s.id === other.tagId);
  const otherName = other?.name ? `number ${other.name}` : 'another spot';
  const unsentNote = other && !busy && (
    <div role="alert" className="flex flex-col gap-2.5 rounded-3xl border border-ink p-3.5">
      {/* Off the list with its photo still here: most likely the clean was saved and only the answer got lost. Sending it again settles it, and never saves it twice. */}
      <p className="text-sm">{otherSpot
        ? <><span className="font-semibold">Not sent yet: </span>the after photo for {otherName}.</>
        : <><span className="font-semibold">It may already be saved: </span>the after photo for {otherName}. The spot is off the list, but this phone got no answer. Send it again to make sure.</>}</p>
      <div className="flex gap-2.5">
        <button type="button" onClick={discard} className={`${SMALL} flex-1`}>Discard photo</button>
        {otherSpot
          ? <button type="button" onClick={() => open(otherSpot.id)} className={`${SMALL} flex-1`}>Open it</button>
          : <button type="button" onClick={() => save({ ...other, far: undefined })} className={`${SMALL} flex-1`}>Send again</button>}
      </div>
    </div>
  );

  if (!spot) {
    return (
      <div className="flex flex-col gap-2">
        <h2 ref={heading} tabIndex={-1} className="text-2xl font-bold tracking-[-0.04em] outline-none">{spots.length ? (here ? 'Nearest first' : 'To clean') : loaded ? 'Nothing to clean' : failed ? 'No list yet' : 'Loading…'}</h2>
        <p role="status" className="text-sm font-semibold empty:hidden">{done && <>{done} <span aria-hidden="true">✓</span></>}</p>
        {unsentNote}
        {other && busy && <p role="status" className="text-sm font-semibold">Sending the after photo for {otherName}…</p>}
        {!unsentNote && error && <ErrorNote>{error}</ErrorNote>}
        {loaded && !spots.length && <p className="text-sm text-quiet">Spots show up here as soon as someone logs them.</p>}
        <ul className="-mx-2">
          {spots.slice(0, SHOW).map((s) => (
            <li key={s.id} className="border-b border-rule last:border-0">
              <button type="button" onClick={() => open(s.id)} className={`flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left ${FOCUS} focus-visible:-outline-offset-2`}>
                <Number_ n={s.spotNumber} />
                <span className="min-w-0">
                  <span className="block font-semibold tracking-tight">{where(s) || 'On the street'}</span>
                  <span className="block text-sm text-quiet">{about(s)}{s.test && '. Test spot'}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {spots.length > SHOW && <p className="text-sm text-quiet">And {spots.length - SHOW} farther away.</p>}
      </div>
    );
  }

  const mine = waiting?.tagId === spot.id ? waiting : null;
  const taken = !spot.spotNumber && !mine && takenBy !== null;
  const blocked = taken || other !== null;
  const chalk = spot.spotNumber ?? mine?.spotNumber ?? number ?? undefined;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Number_ n={spot.spotNumber} big />
        <div className="min-w-0 flex-1">
          <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold leading-tight tracking-tight outline-none">{where(spot) || 'On the street'}</h2>
          <p className="text-sm text-quiet">{about(spot)}. {ratingWords(spot)}</p>
          {spot.test && <p className="text-sm font-semibold">Test spot</p>}
        </div>
        <button type="button" onClick={() => open(null)} className={`${SMALL} shrink-0`}>List</button>
      </div>
      <BeforePhoto key={spot.id} store={store} tagId={spot.id} className={`${mine || other ? 'h-[110px]' : 'h-[clamp(120px,24dvh,220px)]'} shrink-0 rounded-3xl`} />
      {unsentNote}
      {taken && !other && <ErrorNote>{stillToSend(takenBy, 'Log')}</ErrorNote>}
      {!mine && !blocked && <p className="text-sm text-quiet">{spot.spotNumber
        ? 'Clean it, then chalk a tick beside the number. Get the clean ground, the number and the tick in one photo.'
        : <>This one has no number yet. Clean it, then chalk <span className="font-semibold text-ink">number {chalk ?? '…'}</span> and a tick, and get both in the photo.</>}</p>}
      {!other && error && <ErrorNote>{error}</ErrorNote>}
      {mine?.far !== undefined && !busy && <ErrorNote>Your phone says you’re {mine.far} m from this spot. Is this the right number?</ErrorNote>}
      {mine && !busy ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex gap-2.5">
            <button type="button" onClick={discard} className={`${BTN_SECONDARY} ${FOCUS} h-[58px]`}>Discard</button>
            <button type="button" onClick={() => save({ ...mine, far: undefined })} className={`${BTN_PRIMARY} ${FOCUS}`}>Try again</button>
          </div>
          {mine.far !== undefined && <button type="button" onClick={() => save({ ...mine, far: undefined, locationWrong: true })} className={`${BTN_SECONDARY} ${FOCUS}`}>My location is wrong, save it</button>}
        </div>
      ) : busy || blocked || !chalk ? <div className={`${BTN_PRIMARY} opacity-40`}>{busy ? 'Saving…' : blocked ? 'Take after photo' : failed ? 'No number yet' : 'Loading…'}</div>
        : <PhotoButton className={BTN_PRIMARY} onPhoto={(file) => save({ tagId: spot.id, file, name: chalk, spotNumber: spot.spotNumber ? undefined : chalk, roundId })}><CameraIcon />Take after photo</PhotoButton>}
      <div className="flex gap-2.5">
        {CLOSE.map((c) => <button key={c.reason} type="button" disabled={busy} onClick={() => setAsking(c)} className={`${SMALL} flex-1`}>{c.label}</button>)}
      </div>
      {asking && <ConfirmDialog title={asking.title} confirmLabel={asking.label} onClose={() => setAsking(null)} onConfirm={() => close(asking.reason)}>{asking.text}</ConfirmDialog>}
    </div>
  );
}
