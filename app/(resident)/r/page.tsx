'use client';
// R4 (public map, no photos) and the way into R1. Two jobs: see where waste is, and log it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AdminButton } from '@/components/AdminButton';
import type { Bounds, PublicTag } from '@/lib/data/types';
import { CameraIcon, PhotoButton } from '@/components/resident/PhotoButton';
import { ResidentMap } from '@/components/resident/ResidentMap';
import { WasteCard } from '@/components/resident/WasteCard';
import { BTN_PRIMARY, ErrorNote, FOCUS } from '@/components/resident/ui';
import { spotLines } from '@/components/resident/helpers';
import { useLocation } from '@/components/resident/useLocation';
import { useResident } from '@/components/resident/useResident';
import { DOG_PARKS } from '@/lib/geo/dogParks';
import { inNeighborhood } from '@/lib/geo/neighborhood';
import { countWaste } from '@/lib/rules/spots';
import { leavePhoto } from '@/lib/ui/pendingPhoto';

export default function ResidentHome() {
  const router = useRouter();
  const { store } = useResident();
  const loc = useLocation();
  const [tags, setTags] = useState<PublicTag[]>([]);
  const [now, setNow] = useState('');
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<Bounds | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const m = await store.listPublicMap();
      setNow(new Date().toISOString()); setTags(m.tags); setFailed(false);
    } catch { setFailed(true); }
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('all', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  // The card for the mark that was tapped. A spot that has left the map takes its card along.
  const card = useMemo(() => {
    if (!selected) return null;
    const park = DOG_PARKS.find((p) => p.id === selected);
    if (park) return { title: park.name, line: `Drop-off at ${park.where}` };
    const tag = tags.find((t) => t.id === selected);
    return tag ? spotLines(tag, now) : null;
  }, [selected, tags, now]);

  // Around the resident when they are in the area, otherwise the part of the map they are looking at.
  const near = !!loc.point && inNeighborhood(loc.point);
  const spots = useMemo(() => {
    if (!now) return null; // nothing has loaded yet, which is not the same as nothing there
    if (near && loc.point) return countWaste(tags, { here: loc.point });
    return view ? countWaste(tags, { view }) : null;
  }, [now, near, loc.point, tags, view]);
  const showsTests = tags.some((t) => t.test);

  return (
    <main className="flex h-dvh flex-col">
      <header className="on-brand flex items-center justify-between gap-4 bg-brand px-5 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] text-on-brand">
        <h1><span role="img" aria-label="WSTED" className="wsted-mark block h-[46px] w-[48px]" /></h1>
        <AdminButton store={store} />
      </header>

      <section aria-label="Map" className="relative min-h-0 flex-1">
        <ResidentMap tags={tags} parks={DOG_PARKS} user={loc.point} selected={selected} onSelect={setSelected} onLocate={loc.locate} onView={setView} raised={showsTests} className="absolute inset-0" />
        <div className="absolute inset-x-3 top-3 z-10 flex flex-col gap-2">
          {spots !== null && <WasteCard spots={spots} near={near} />}
          <div className="flex flex-col gap-2" aria-live="polite">
            {failed && <ErrorNote>Couldn’t load the map. Check your signal. It tries again when something changes.</ErrorNote>}
            {card && (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-ink bg-card py-2 pl-4 pr-1">
                <div className="py-1">
                  <p className="font-semibold">{card.title}</p>
                  <p className="text-sm text-quiet">{card.line}</p>
                </div>
                <button type="button" onClick={() => setSelected(null)} aria-label="Close" className={`flex size-11 shrink-0 items-center justify-center rounded-lg ${FOCUS}`}>
                  <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M2 2l12 12M14 2 2 14" /></svg>
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-8 z-10 flex flex-col items-start gap-2 text-xs font-medium">
          {showsTests && <p className="flex h-9 items-center gap-1.5 rounded-full border border-rule bg-card px-3.5"><span aria-hidden="true" className="size-4 rounded-full border-2 border-dashed border-quiet" />Test spot, not real waste</p>}
          <ul aria-label="What the marks mean" className="flex h-9 w-full items-center justify-between gap-1 rounded-full border border-rule bg-card px-3.5">
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-full bg-ink" />Waste</li>
            <li className="flex items-center gap-1.5"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18"><circle cx="9" cy="9" r="8.2" fill="var(--overdue)" stroke="var(--ink)" strokeWidth="1.4" /><path d="M9 4.6v5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" /><circle cx="9" cy="13" r="1.3" fill="#FFFFFF" /></svg>Steer clear</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="flex size-5 items-center justify-center rounded-full border border-ink bg-brand text-ink"><span className="wb-mark h-[11px] w-[14px]" /></span>Cleaned</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-[3px] border-2 border-ink" />Drop-off</li>
          </ul>
        </div>
      </section>

      <div className="relative z-10 -mt-5 flex flex-col rounded-t-[20px] bg-card px-5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-5">
        <PhotoButton className={BTN_PRIMARY} onPhoto={(f) => { leavePhoto(f); router.push('/r/report'); }}><CameraIcon />Log waste</PhotoButton>
        <nav aria-label="More" className="flex justify-between">
          {([['/r/reports', 'My spots'], ['/r/feedback', 'Feedback'], ['/r/about', 'About']] as const).map(([href, label]) => (
            <Link key={href} href={href} className={`flex min-h-12 items-center px-3 font-semibold underline underline-offset-4 ${FOCUS}`}>{label}</Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
