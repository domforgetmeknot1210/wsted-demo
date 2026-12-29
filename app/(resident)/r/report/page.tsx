'use client';
// R1 (photo, GPS or pin, weak-connection retry), R3 (duplicate check). One photo, one place, Send.
// The camera opens from the map, so the photo is usually here already. "Log another" opens it again from the same page:
// a resident can log one corner after another, and each photo finds its own place.
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { PublicTag } from '@/lib/data/types';
import { lazyMap } from '@/components/lazyMap';
import { RULES } from '@/lib/rules/config';
import { CameraIcon, PhotoButton } from '@/components/resident/PhotoButton';
import { BTN_SECONDARY, BTN_PRIMARY, BigTitle, CloseIcon, DuplicateCard, ErrorNote, FOCUS, PILL, ROUND, TopBar } from '@/components/resident/ui';
import { errorMessage, isDataError, limitMessage, lostCall, unresolvedDuplicates, withRetry } from '@/components/resident/helpers';
import { useLocation } from '@/components/resident/useLocation';
import { useResident } from '@/components/resident/useResident';
import type { Point } from '@/lib/data/types';
import { nextReportAt } from '@/lib/rules/checks';
import { requestedTagId } from '@/lib/rules/report';
import { takeWaitingPhoto } from '@/lib/ui/pendingPhoto';

const PickMap = lazyMap(() => import('@/components/resident/PickMap').then((m) => m.PickMap));

const NEED_LOCATION = 'We need a location. Allow location access, or tap the map to drop a pin.';

const CLOSE = <Link href="/r" aria-label="Back to map" className={`${ROUND} ${FOCUS}`}><CloseIcon /></Link>;

type Done = 'sent' | 'same' | 'test';

export default function ReportPage() {
  const router = useRouter();
  const { store } = useResident();
  const loc = useLocation({ perReport: true });
  const { startFresh, showMap } = loc;
  const [pin, setPin] = useState<Point | null>(null);
  // One id per report, kept until it is sent, so trying again never logs the same spot twice. A new photo or a moved pin
  // is a new report.
  const request = useRef<{ for: string; id: string } | null>(null);
  // The file and its preview URL travel together, so a retake never shows (or leaks) the old URL.
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  const urlRef = useRef<string | null>(null);
  const photo = shot?.file ?? null;
  const preview = shot?.url ?? null;
  const setPhoto = useCallback((file: File | null) => {
    request.current = null;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = file ? URL.createObjectURL(file) : null;
    setShot(file && urlRef.current ? { file, url: urlRef.current } : null);
  }, []);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);
  const [dups, setDups] = useState<PublicTag[]>([]);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [now, setNow] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  // A pin only matters while GPS is unavailable; a demo location wins over it.
  const point = loc.source === 'demo' ? loc.point : pin ?? loc.point;
  const lat = point?.lat;
  const lng = point?.lng;

  // R3: look for an active tag nearby as soon as there is a point, so the card is there before Send. `done` is here so
  // a new report checks again even from the very same spot.
  useEffect(() => {
    if (!store || done || lat === undefined || lng === undefined) return;
    let alive = true;
    store.checkDuplicate({ lat, lng }).then((d) => { if (alive) { setDups(d); setNow(new Date().toISOString()); } }).catch(() => {});
    return () => { alive = false; };
  }, [store, done, lat, lng]);

  const clearForm = useCallback(() => {
    setPhoto(null); setPin(null);
    setDups([]); setDismissed(new Set()); setError(null); setNotice(null); setDone(null);
  }, [setPhoto]);
  /** A new photo is a new spot: everything about the last one goes, and the phone looks for its place again. */
  const logPhoto = useCallback((f: File) => { clearForm(); setPhoto(f); startFresh(); }, [clearForm, setPhoto, startFresh]);
  // The photo taken with "Log waste" on the map.
  useEffect(() => {
    const t = setTimeout(() => { const f = takeWaitingPhoto(); if (f) setPhoto(f); }, 0);
    return () => clearTimeout(t);
  }, [setPhoto]);

  // Next keeps this page alive in the background when you leave it, so clear the form on the way out; otherwise the
  // next "Log waste" opens on the last confirmation, or with the last pin. A report still being sent is left alone.
  const sending = useRef(false);
  useEffect(() => () => { if (!sending.current) clearForm(); }, [clearForm]);

  const pending = unresolvedDuplicates(dups, dismissed);

  const send = useCallback(async () => {
    if (!store || busy) return;
    setError(null); setNotice(null);
    if (!photo) { setError('Take a photo first. It never goes on the map.'); return; }
    if (!point) { showMap(); setError(NEED_LOCATION); return; }
    const place = pin ? `${pin.lat},${pin.lng}` : 'phone';
    if (request.current?.for !== place) request.current = { for: place, id: crypto.randomUUID() };
    const requestId = request.current.id;
    const onRetry = () => setNotice('Weak connection. Trying once more…');
    setBusy(true); sending.current = true;
    try {
      // Fresh check right before sending, in case someone reported it since the card was drawn.
      const fresh = await withRetry(() => store.checkDuplicate(point), { onRetry });
      setDups(fresh); setNow(new Date().toISOString());
      if (unresolvedDuplicates(fresh, dismissed).length) {
        setError('There’s already a report nearby. Choose “Same one” or “It’s a different one” above, then send.');
        return;
      }
      // A demo location is a made-up place, so what is sent from it is a test.
      const test = loc.source === 'demo';
      const sent = await withRetry(() => store.createTag({ photo, point, requestId, ...(test ? { test } : {}) }), { onRetry });
      setPhoto(null); // the raw photo is not shown again
      setDone(sent.test ? 'test' : 'sent');
    } catch (e) {
      if (isDataError(e) && e.code === 'rate_limited') {
        const mine = await store.listMyReports().catch(() => []);
        setError(`${limitMessage(nextReportAt(mine.map((r) => r.tag.createdAt), new Date().toISOString(), RULES.reportRateLimitPerHour))} Your photo is still here.`);
        return;
      }
      const lost = lostCall(e);
      // It may have arrived after all. Then it is this very report, not a neighbor's, so it must not ask "Same one?".
      if (lost) setDismissed((d) => new Set([...d, requestedTagId(requestId)!]));
      setError(errorMessage(e) + (lost ? ' Your photo is still here.' : ''));
    } finally { sending.current = false; setBusy(false); setNotice(null); }
  }, [store, busy, photo, point, pin, loc.source, dismissed, setPhoto, showMap]);

  async function sameOne() {
    if (!store || !pending.length) return;
    setBusy(true); setError(null);
    try {
      await withRetry(() => store.confirmDuplicate(pending[0].id));
      setPhoto(null);
      setDone('same');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <main className="flex min-h-dvh flex-1 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div role="status" className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <span aria-hidden="true" className="mb-4 flex size-24 items-center justify-center rounded-full bg-ink text-card">
            <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
          </span>
          <h1 className="display">{done === 'same' ? 'Counted' : done === 'test' ? 'Test spot logged' : 'Spot logged'}</h1>
          <p className="max-w-72 text-quiet">{done === 'same' ? 'It’s already on the map. Your photo wasn’t sent.' : done === 'test' ? 'Only this phone sees it on the map, and it isn’t in the count.' : 'It’s on the map now. An admin checks each one.'}</p>
        </div>
        <div className="flex flex-col gap-3">
          <PhotoButton className={BTN_PRIMARY} onPhoto={logPhoto}><CameraIcon />Log another</PhotoButton>
          <button type="button" onClick={() => router.push('/r')} className={`${BTN_SECONDARY} ${FOCUS}`}>Back to the map</button>
        </div>
      </main>
    );
  }

  if (!photo || !preview) {
    return (
      <main className="flex min-h-dvh flex-1 flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <TopBar aside={CLOSE} />
        <div className="mx-5 flex flex-1 flex-col gap-3 pt-4">
          <BigTitle second="Start with a photo">Log waste</BigTitle>
          <div className="mt-auto" />
          <PhotoButton className={BTN_PRIMARY} onPhoto={logPhoto}><CameraIcon />Take photo</PhotoButton>
          <p className="text-center text-xs text-quiet">The WSTED team sees your photo, and we delete it after a day. It never goes on the map.</p>
        </div>
      </main>
    );
  }

  const shownError = error === NEED_LOCATION && point ? null : error; // a location has arrived since Send was pressed
  const where = point ? (pin ? 'Pin placed' : loc.source === 'demo' ? 'Demo location' : 'Place found')
    : loc.status !== 'locating' ? 'Location is off'
    : loc.needsMap ? 'Finding you is taking a while' : 'Finding you…';
  const mapHelp = pin ? 'Tap the map to move the pin.'
    : point ? `${point.accuracyM ? `Within ${point.accuracyM} m. ` : ''}Wrong spot? Tap the map to move the pin.`
    : 'Tap the map where the waste is.';

  return (
    <main className="flex min-h-dvh flex-1 flex-col">
        <section aria-label="Photo" className="relative h-[36dvh] min-h-56 shrink-0 bg-rule">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview, never stored or shown elsewhere */}
          <img src={preview} alt="Preview of your photo" className="size-full object-cover" />
          <div className="absolute inset-x-5 top-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between">
            {CLOSE}
            <PhotoButton className={PILL} onPhoto={(f) => { setPhoto(f); setError(null); startFresh(); }}>Retake</PhotoButton>
          </div>
        </section>

      <div className="relative -mt-9 flex flex-1 flex-col gap-4 rounded-t-[36px] bg-card px-5 pb-[max(1.125rem,env(safe-area-inset-bottom))] pt-6 shadow-[0_-10px_34px_rgba(0,0,0,0.14)]">
        <div className="text-[clamp(30px,9.5vw,40px)] font-bold leading-none tracking-[-0.045em]">
          <h1>Log waste</h1>
          <p role="status" className="text-quiet">{where}</p>
        </div>

        <section aria-label="Place" className="flex flex-col gap-2">
          <PickMap value={point ?? null} start={loc.lastSeen} onPick={(p) => { setPin(p); }} className="h-40 overflow-hidden rounded-3xl bg-rule" />
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-quiet">{mapHelp}</p>
            {(pin || loc.needsMap) && loc.source !== 'demo' && (
              <button type="button" onClick={() => { setPin(null); loc.retry(); }} className={`h-11 shrink-0 rounded-full border border-ink bg-card px-4 text-sm font-semibold ${FOCUS}`}>Find me again</button>
            )}
          </div>
        </section>

        {point && pending.length > 0 && (
          <DuplicateCard
            point={point}
            dups={pending}
            now={now || new Date(0).toISOString()}
            busy={busy}
            onSame={sameOne}
            onDifferent={() => { setDismissed(new Set([...dismissed, ...pending.map((d) => d.id)])); setError(null); }}
          />
        )}

        <div aria-live="polite" className="flex flex-col gap-2">
          {notice && <p className="text-sm text-quiet">{notice}</p>}
          {shownError && <ErrorNote>{shownError}</ErrorNote>}
        </div>

        <div className="mt-auto pt-1">
          <button type="button" onClick={send} disabled={busy} className={`${BTN_PRIMARY} ${FOCUS}`}>{busy ? 'Sending…' : 'Send'}</button>
          <p className="mt-2 text-center text-xs text-quiet">The WSTED team sees your photo, and we delete it after a day.</p>
        </div>
      </div>
    </main>
  );
}
