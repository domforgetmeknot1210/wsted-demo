'use client';
// R4 (public map, no photos), R7 (neighborhood counter), entry to R1 and R6.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RoleSwitcher } from '@/components/RoleSwitcher';
import type { NeighborhoodStats } from '@/lib/data/DataStore';
import type { Dropoff, PublicTag } from '@/lib/data/types';
import { StaticMap } from '@/components/resident/StaticMap';
import { DemoLocation } from '@/components/resident/DemoLocation';
import { BTN_PRIMARY, BTN_SECONDARY, CounterStrip, FOCUS } from '@/components/resident/ui';
import { formatDistance, sortDropoffs, weekPeriod } from '@/components/resident/helpers';
import { useLocation } from '@/components/resident/useLocation';
import { DEMO_SPOT, atDemoSpot, scatteredDemoSpot } from '@/lib/ui/demo';
import { DROPOFF_STATUS_WORDS } from '@/lib/ui/status';
import { ErrorNote } from '@/components/resident/ui';
import { useResident } from '@/components/resident/useResident';

const EPOCH = '1970-01-01T00:00:00.000Z';

export default function ResidentHome() {
  const { store } = useResident();
  const loc = useLocation();
  const [map, setMap] = useState<{ tags: PublicTag[]; dropoffs: Dropoff[] }>({ tags: [], dropoffs: [] });
  const [stats, setStats] = useState<NeighborhoodStats | null>(null);
  const [now, setNow] = useState('');
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const t = new Date().toISOString();
      const [m, s] = await Promise.all([store.listPublicMap(), store.neighborhoodStats(weekPeriod(t))]);
      setNow(t); setMap(m); setStats(s); setFailed(false);
    } catch { setFailed(true); }
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('all', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  const open = map.tags.filter((t) => t.status !== 'cleaned').length;
  const nearest = loc.point ? sortDropoffs(map.dropoffs, loc.point)[0] : undefined;

  return (
    <main className="flex flex-1 flex-col">
      <header className="on-brand mb-3 flex items-center justify-between gap-4 bg-brand px-5 pb-3 pt-5 text-on-brand">
        <div className="flex items-center gap-3">
          <span role="img" aria-label="WSTED" className="wsted-mark h-[42px] w-[44px]" />
          <span className="label">Williamsburg · Brooklyn</span>
        </div>
        <RoleSwitcher />
      </header>

      <section aria-label="Map" className="relative mx-3">
        <StaticMap tags={map.tags} dropoffs={map.dropoffs} now={now || EPOCH} user={loc.point} className="h-[42dvh] min-h-[300px]" />
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-wrap gap-2">
          <span className="label rounded-full border border-rule bg-card px-2.5 py-1.5 text-ink!">{open} open</span>
          {nearest?.distanceM !== undefined && (
            <span className="label rounded-full border border-rule bg-card px-2.5 py-1.5 text-ink!">
              Nearest drop-off · {formatDistance(nearest.distanceM)} · {DROPOFF_STATUS_WORDS[nearest.dropoff.status]}
            </span>
          )}
        </div>
      </section>

      <div className="mx-5 mt-3">
        <DemoLocation target={DEMO_SPOT} active={loc.source === 'demo' && atDemoSpot(loc.point)} onUse={() => loc.setManual(scatteredDemoSpot(), 'demo')} onClear={() => loc.setManual(null)} />
      </div>
      {failed && <div className="mx-5 mt-3"><ErrorNote>Couldn’t load the map. Pull to refresh, or reset the demo from the admin tab.</ErrorNote></div>}

      <div className="mx-5 mt-4"><CounterStrip stats={stats} /></div>

      <div className="mx-5 mb-5 mt-4 flex flex-col gap-2">
        <Link href="/r/report" className={`${BTN_PRIMARY} ${FOCUS}`}>Report waste</Link>
        <Link href="/r/dropoffs" className={`${BTN_SECONDARY} ${FOCUS}`}>Find a drop-off</Link>
      </div>
    </main>
  );
}
