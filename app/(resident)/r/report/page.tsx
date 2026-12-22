'use client';
// R1 (photo, GPS or pin, weak-connection retry), R2 (size and surface), R3 (duplicate check).
// Three taps from home: Report waste, Take photo, Send report. "Report another" starts again on the same page, so a
// resident can log one corner after another; each report finds its own location.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { PublicTag, Tag, TagSize, TagSurface } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { RoleSwitcher } from '@/components/RoleSwitcher';
import { PickMap } from '@/components/resident/PickMap';
import { DemoLocation } from '@/components/resident/DemoLocation';
import { BTN_INK, BTN_SECONDARY, BTN_PRIMARY, ChipGroup, DuplicateCard, ErrorNote, FOCUS, PageHeader } from '@/components/resident/ui';
import { SIZE_CHIPS, SURFACE_CHIPS, errorMessage, isDataError, unresolvedDuplicates, withRetry } from '@/components/resident/helpers';
import { useLocation } from '@/components/resident/useLocation';
import { useResident } from '@/components/resident/useResident';
import type { Point } from '@/lib/data/types';
import { DEMO_SPOT, atDemoSpot, scatteredDemoSpot } from '@/lib/ui/demo';

const NEED_LOCATION = 'We need a location. Allow location access, or tap the map to drop a pin.';

type Done = { kind: 'sent'; tag: Tag } | { kind: 'same' };

export default function ReportPage() {
  const router = useRouter();
  const { store } = useResident();
  const loc = useLocation({ perReport: true });
  const { startFresh, showMap } = loc;
  const [pin, setPin] = useState<Point | null>(null);
  // The file and its preview URL travel together, so a retake never shows (or leaks) the old URL.
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null);
  const urlRef = useRef<string | null>(null);
  const photo = shot?.file ?? null;
  const preview = shot?.url ?? null;
  const setPhoto = useCallback((file: File | null) => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = file ? URL.createObjectURL(file) : null;
    setShot(file && urlRef.current ? { file, url: urlRef.current } : null);
  }, []);
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);
  const [size, setSize] = useState<TagSize>();
  const [surface, setSurface] = useState<TagSurface>();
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
    setPhoto(null); setPin(null); setSize(undefined); setSurface(undefined);
    setDups([]); setDismissed(new Set()); setError(null); setNotice(null); setDone(null);
  }, [setPhoto]);
  const reportAnother = useCallback(() => { clearForm(); startFresh(); }, [clearForm, startFresh]);

  // Next keeps this page alive in the background when you leave it, so clear the form on the way out; otherwise the
  // next "Report waste" opens on the last confirmation, or with the last pin. A report still being sent is left alone.
  const sending = useRef(false);
  useEffect(() => () => { if (!sending.current) clearForm(); }, [clearForm]);

  const pending = unresolvedDuplicates(dups, dismissed);

  const send = useCallback(async () => {
    if (!store || busy) return;
    setError(null); setNotice(null);
    if (!photo) { setError('Take a photo first. Crews use it to find the spot; it never goes on the public map.'); return; }
    if (!point) { showMap(); setError(NEED_LOCATION); return; }
    setBusy(true); sending.current = true;
    try {
      // Fresh check right before sending, in case someone reported it since the card was drawn.
      const fresh = await store.checkDuplicate(point);
      setDups(fresh); setNow(new Date().toISOString());
      if (unresolvedDuplicates(fresh, dismissed).length) {
        setError('There’s already a report nearby. Choose “Same one” or “It’s a different one” above, then send.');
        return;
      }
      const tag = await withRetry(() => store.createTag({ photo, point, size, surface }), {
        onRetry: () => setNotice('Weak connection. Trying once more…'),
      });
      setPhoto(null); // the raw photo is not shown again
      setDone({ kind: 'sent', tag });
    } catch (e) {
      setError(errorMessage(e) + (isDataError(e) ? '' : ' Your photo is still here.'));
    } finally { sending.current = false; setBusy(false); setNotice(null); }
  }, [store, busy, photo, point, size, surface, dismissed, setPhoto, showMap]);

  async function sameOne() {
    if (!store || !pending.length) return;
    setBusy(true); setError(null);
    try {
      await withRetry(() => store.confirmDuplicate(pending[0].id));
      setPhoto(null);
      setDone({ kind: 'same' });
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <main className="flex flex-1 flex-col">
        <PageHeader title="Report waste" back={null} aside={<RoleSwitcher />} />
        <div role="status" className="mx-5 flex flex-col gap-3 rounded-xl border border-ink bg-card p-5">
          <p className="label flex items-center gap-2 text-ink!"><span aria-hidden="true">✓</span>{done.kind === 'same' ? 'Logged' : 'Photo and location received'}</p>
          <h2 className="text-xl font-semibold">{done.kind === 'same' ? 'Counted with the first report' : done.tag.status === 'reported' ? 'Report sent to the WSTED team' : 'Report sent. The WSTED crew has been alerted'}</h2>
          <p className="text-sm leading-snug text-quiet">
            {done.kind === 'same'
              ? 'No second tag. Your confirmation helps the crew see it matters.'
              : done.tag.status === 'reported'
                ? `The WSTED team checks a new reporter’s first ${RULES.newReporterModeration} reports, then alerts the cleanup crew. Follow it in My reports.`
                : 'The crew on shift nearby has it in their queue. It shows on the map as a WSTED mark, never as your photo, and you’ll hear when it’s cleaned.'}
          </p>
          <button type="button" onClick={reportAnother} className={`${BTN_PRIMARY} ${FOCUS}`}>Report another</button>
          {done.kind === 'sent' && <button type="button" onClick={() => router.push('/r/reports')} className={`h-11 rounded-lg border border-ink px-3 text-sm font-semibold ${FOCUS}`}>See it in My reports</button>}
          <button type="button" onClick={() => router.push('/r')} className={`${BTN_SECONDARY} ${FOCUS}`}>Back to the map</button>
        </div>
      </main>
    );
  }

  const shownError = error === NEED_LOCATION && point ? null : error; // a location has arrived since Send was pressed
  const mapHelp = pin ? 'Tap the map to move the pin.'
    : point ? 'If the pin is in the wrong place, tap the map to move it.'
    : loc.status === 'locating' ? 'Finding you is taking a while. Tap the map where the waste is, or try again.'
    : 'Location is off. Tap the map where the waste is.';
  const where = !point ? (loc.status === 'locating' ? 'Finding you…' : 'No location yet')
    : `${loc.source === 'demo' ? 'Demo location' : pin ? 'Pin dropped' : 'Location found'}${point.accuracyM ? ` · ±${point.accuracyM} m` : ''}`;

  return (
    <main className="flex flex-1 flex-col pb-6">
      <PageHeader title="Report waste" sub="Photo, place, send" aside={<RoleSwitcher />} />

      <div className="mx-5 flex flex-col gap-4">
        <section aria-label="Photo" className="flex flex-col gap-2">
          {preview && photo ? (
            <div className="relative h-48 overflow-hidden rounded-xl bg-rule">
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview, never stored or shown elsewhere */}
              <img src={preview} alt="Preview of your photo" className="size-full object-cover" />
            </div>
          ) : null}
          <label className={`relative cursor-pointer ${preview ? BTN_SECONDARY : BTN_PRIMARY} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink`}>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) { setPhoto(f); setError(null); startFresh(); } e.target.value = ''; }}
            />
            {preview ? 'Retake photo' : 'Take photo'}
          </label>
          <p className="text-xs text-quiet">The WSTED team and crew see your photo, and we delete it after a day.</p>
        </section>

        <section aria-label="Location" className="flex flex-col gap-2">
          <span className="label" role="status">{where}</span>
          {loc.needsMap || (pin && loc.source !== 'demo') ? (
            <>
              <p className="text-sm">{mapHelp}</p>
              <PickMap value={point ?? null} start={loc.lastSeen} onPick={(p) => { setPin(p); }} className="h-56 overflow-hidden rounded-xl border border-rule" />
              <button type="button" onClick={() => { setPin(null); loc.retry(); }} className={`h-11 self-start rounded-lg border border-rule px-3 text-sm ${FOCUS}`}>Try my location again</button>
            </>
          ) : null}
          <DemoLocation target={DEMO_SPOT} active={loc.source === 'demo' && atDemoSpot(loc.point)} onUse={() => { setPin(null); loc.setManual(scatteredDemoSpot(), 'demo'); }} onClear={() => loc.setManual(null)} />
        </section>

        <ChipGroup legend="Size" options={SIZE_CHIPS} value={size} onChange={setSize} />
        <ChipGroup legend="Where is it" options={SURFACE_CHIPS} value={surface} onChange={setSurface} />

        {point && pending.length > 0 && (
          <DuplicateCard
            point={point}
            dups={pending}
            now={now || new Date(0).toISOString()}
            busy={busy}
            onSame={sameOne}
            onDifferent={() => setDismissed(new Set([...dismissed, ...pending.map((d) => d.id)]))}
          />
        )}

        <div aria-live="polite" className="flex flex-col gap-2">
          {notice && <p className="text-sm text-quiet">{notice}</p>}
          {shownError && <ErrorNote>{shownError}</ErrorNote>}
        </div>

        <div>
          <button type="button" onClick={send} disabled={busy} className={`${photo ? BTN_PRIMARY : BTN_INK} ${FOCUS}`}>{busy ? 'Sending…' : 'Send report'}</button>
          <p className="mt-2.5 text-center text-xs text-quiet">Shows on the map as a WSTED mark, never as your photo.</p>
        </div>
      </div>
    </main>
  );
}
