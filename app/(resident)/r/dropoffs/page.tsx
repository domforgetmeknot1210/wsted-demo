'use client';
// R6: drop-offs with status and distance, log a drop (25 m check), report one full.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Dropoff, PublicTag } from '@/lib/data/types';
import { StaticMap } from '@/components/resident/StaticMap';
import { RoleSwitcher } from '@/components/RoleSwitcher';
import { DemoLocation } from '@/components/resident/DemoLocation';
import { BTN_PRIMARY, BTN_SECONDARY, DropoffCard, DropoffRow, ErrorNote, FOCUS, PageHeader } from '@/components/resident/ui';
import { errorMessage, sortDropoffs } from '@/components/resident/helpers';
import { useLocation } from '@/components/resident/useLocation';
import { DEMO_LOCATION_LABEL, demoPointNear, isAt } from '@/lib/ui/demo';
import { useResident } from '@/components/resident/useResident';

const EPOCH = '1970-01-01T00:00:00.000Z';

export default function DropoffsPage() {
  const { store, me } = useResident();
  const loc = useLocation();
  const [data, setData] = useState<{ tags: PublicTag[]; dropoffs: Dropoff[] }>({ tags: [], dropoffs: [] });
  const [now, setNow] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState<'drop' | 'full' | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!store) return;
    try { const m = await store.listPublicMap(); setNow(new Date().toISOString()); setData(m); } catch (e) { setMessage({ kind: 'error', text: errorMessage(e) }); }
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('dropoffs', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  const rows = useMemo(() => sortDropoffs(data.dropoffs, loc.point), [data.dropoffs, loc.point]);
  const selected = rows.find((r) => r.dropoff.id === chosen) ?? rows.find((r) => r.dropoff.status === 'available') ?? rows[0];

  async function logDrop() {
    if (!store || !selected) return;
    if (!loc.point) { setMessage({ kind: 'error', text: 'We need your location to check you’re at the drop-off. Allow location access, then try again.' }); return; }
    setBusy('drop'); setMessage(null);
    try {
      await store.logDrop(selected.dropoff.id, loc.point);
      setMessage({ kind: 'ok', text: 'Drop logged. Thanks for bagging it.' });
    } catch (e) { setMessage({ kind: 'error', text: errorMessage(e) }); } finally { setBusy(null); }
  }

  async function reportFull() {
    if (!store || !selected) return;
    setBusy('full'); setMessage(null);
    try {
      await store.reportFull(selected.dropoff.id);
      setMessage({ kind: 'ok', text: 'Marked full. The crew has been told.' });
      await load();
    } catch (e) { setMessage({ kind: 'error', text: errorMessage(e) }); } finally { setBusy(null); }
  }

  return (
    <main className="flex flex-1 flex-col pb-6">
      <PageHeader title="Drop-offs" sub="Log a drop, report one full" aside={<RoleSwitcher />} />
      <section aria-label="Map" className="mx-3">
        <StaticMap tags={[]} dropoffs={data.dropoffs} now={now || EPOCH} user={loc.point} selected={selected?.dropoff.point} className="h-[30dvh] min-h-[220px]" />
      </section>

      <div className="mx-5 mt-4 flex flex-col gap-4">
        {!me && <p className="rounded-xl border border-rule bg-card p-3 text-sm text-quiet">No account on this tab yet. Pick Resident in the demo menu on the map screen to log drops.</p>}
        {loc.status === 'denied' || loc.status === 'unavailable' ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-quiet">Location is off, so distances are missing.</p>
            <button type="button" onClick={loc.locate} className={`h-11 shrink-0 rounded-lg border border-ink px-3 text-sm font-semibold ${FOCUS}`}>Try again</button>
          </div>
        ) : null}

        {selected && (
          <DropoffCard dropoff={selected.dropoff} distanceM={selected.distanceM} now={now || EPOCH}>
            <div className="flex flex-col gap-2">
              <button type="button" onClick={logDrop} disabled={busy !== null || selected.dropoff.status !== 'available'} className={`${BTN_PRIMARY} ${FOCUS}`}>{busy === 'drop' ? 'Logging…' : 'Log a drop'}</button>
              <button type="button" onClick={reportFull} disabled={busy !== null || selected.dropoff.status !== 'available'} className={`${BTN_SECONDARY} ${FOCUS}`}>{busy === 'full' ? 'Telling the crew…' : 'Report it full'}</button>
              {selected.dropoff.status !== 'available' && (
                <p className="text-sm text-quiet">{selected.dropoff.status === 'full' ? 'This one is full. The crew has been told; try another.' : 'This one is out of service right now. Try another.'}</p>
              )}
            </div>
          </DropoffCard>
        )}

        <div aria-live="polite">
          {message && (message.kind === 'error'
            ? <ErrorNote>{message.text}</ErrorNote>
            : <p role="status" className="text-sm text-ink"><span aria-hidden="true">✓ </span>{message.text}</p>)}
        </div>

        {selected && (
          <DemoLocation label={`${DEMO_LOCATION_LABEL} at this drop-off`} target={demoPointNear(selected.dropoff.point)} active={loc.source === 'demo' && isAt(loc.point, selected.dropoff.point)} onUse={(p) => loc.setManual(p, 'demo')} onClear={() => loc.setManual(null)} />
        )}

        <ul className="flex flex-col gap-2" aria-label="Drop-offs, nearest first">
          {rows.map((r) => <DropoffRow key={r.dropoff.id} dropoff={r.dropoff} distanceM={r.distanceM} selected={r.dropoff.id === selected?.dropoff.id} onSelect={() => { setChosen(r.dropoff.id); setMessage(null); }} />)}
        </ul>
        <p className="text-[13px] leading-snug text-quiet">Bags left here are collected by the WSTED crew and go to local processing, not landfill.</p>
      </div>
    </main>
  );
}
