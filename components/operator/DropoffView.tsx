'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '@/components/useStore';
import { DataError } from '@/lib/data/errors';
import type { DataStore } from '@/lib/data/DataStore';
import type { Dropoff } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { DemoLocation } from './DemoLocation';
import { checkOnSite, dropoffStatusWord, errorMessage, formatDistance, mapsUrl, tooFarMessage } from './helpers';
import { useCurrentPoint, useIsApple } from './hooks';
import { BackHeader, PhotoCapture } from './JobShell';
import { DropoffMark } from './Mark';
import { btnPrimary, btnSecondary, card } from './ui';

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Not yet');

/** C7: service a drop-off with a photo and a bag count. */
export function DropoffView({ id }: { id: string }) {
  const store = useStore();
  const [dropoff, setDropoff] = useState<Dropoff | null | undefined>(undefined);

  const load = useCallback(async () => {
    if (!store) return;
    try { setDropoff((await store.listDropoffs()).find((d) => d.id === id) ?? null); } catch { setDropoff(null); }
  }, [store, id]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('dropoffs', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  if (!store || dropoff === undefined) return <main className="mx-auto w-full max-w-md p-5 text-sm text-quiet">Loading…</main>;
  if (dropoff === null) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 p-5">
        <BackHeader title="Drop-off" meta="Not available" />
        <p className={card}>Can&apos;t find this drop-off.</p>
        <Link href="/op" className={btnSecondary}>Back to the queue</Link>
      </main>
    );
  }
  return <Service store={store} dropoff={dropoff} reload={load} />;
}

function Service({ store, dropoff, reload }: { store: DataStore; dropoff: Dropoff; reload: () => Promise<void> }) {
  const gps = useCurrentPoint();
  const apple = useIsApple();
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [bags, setBags] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const n = Number(bags);
  const bagsOk = Number.isInteger(n) && n >= 1 && n <= 99;
  const live = gps.point ? checkOnSite(gps.point, dropoff.point) : null;
  const outOfService = dropoff.status === 'out_of_service';

  async function service() {
    if (!photo || !bagsOk) return;
    setBusy(true); setError(null);
    try {
      const here = await gps.getFix();
      const check = checkOnSite(here, dropoff.point);
      if (!check.ok) { setError(tooFarMessage(check.distanceM)); return; }
      await store.serviceDropoff(dropoff.id, photo, n, here);
      setDone(`Emptied: ${n} ${n === 1 ? 'bag' : 'bags'} logged, ${check.distanceM} m from the drop-off. Status is back to Available.`);
      setPhoto(null);
      await reload();
    } catch (e) { setError(e instanceof DataError ? errorMessage(e) : e instanceof Error ? e.message : errorMessage(e)); } finally { setBusy(false); }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 p-5">
      <BackHeader title={dropoff.name} meta="Drop-off" />
      <section className={`${card} flex items-center gap-3`}>
        <DropoffMark status={dropoff.status} />
        <div className="flex flex-1 flex-col">
          <span className="text-base font-semibold">{dropoffStatusWord(dropoff.status)}</span>
          <span className="label">Last serviced · {when(dropoff.lastServicedAt)}</span>
        </div>
      </section>

      {done && <p role="status" className="rounded-xl border border-ink bg-card p-3 text-sm font-semibold">{done}</p>}
      {error && <p role="alert" className="rounded-xl border border-overdue bg-card p-3 text-sm text-overdue">{error}</p>}

      {outOfService ? (
        <p className={`${card} text-sm`}>This drop-off is out of service, so there is nothing to empty.</p>
      ) : (
        <>
          <PhotoCapture blob={photo} onChange={setPhoto} caption="Emptied" buttonLabel="Take photo of the emptied drop-off" disabled={busy} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="bags" className="text-sm font-semibold">Bags collected</label>
            <input id="bags" type="number" inputMode="numeric" min={1} max={99} value={bags} onChange={(e) => setBags(e.target.value)}
              className="h-11 w-28 rounded-lg border border-rule bg-card px-3 font-mono text-base" aria-invalid={!bagsOk} />
            {!bagsOk && <span className="text-xs text-overdue">Enter a whole number from 1 to 99.</span>}
          </div>
          {live && <p className="label" role="status">You are {formatDistance(live.distanceM)} from the drop-off · needs {RULES.onSiteRadiusM} m or less</p>}
          {!gps.point && gps.error && <p className="text-xs text-quiet">{gps.error}</p>}
          <a href={mapsUrl(dropoff.point, apple)} target="_blank" rel="noopener noreferrer" className={`${btnSecondary} w-full`}>
            Navigate in {apple ? 'Apple Maps' : 'Google Maps'}
          </a>
          <button type="button" className={btnPrimary} disabled={busy || !photo || !bagsOk} onClick={service}>Confirm emptied</button>
          {!photo && <p className="-mt-2 text-xs text-quiet">Needs a photo and a bag count.</p>}
        </>
      )}

      <DemoLocation target={dropoff.point} active={gps.source === 'demo'} label="this drop-off" />
      <Link href="/op" className={`${btnSecondary} w-full`}>Back to the queue</Link>
    </main>
  );
}
