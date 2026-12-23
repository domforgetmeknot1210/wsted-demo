'use client';
// R4 (public map, no photos) and the way into R1. Two jobs: see where waste is, and log it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AdminButton } from '@/components/AdminButton';
import type { PublicTag } from '@/lib/data/types';
import { CameraIcon, PhotoButton } from '@/components/resident/PhotoButton';
import { ResidentMap } from '@/components/resident/ResidentMap';
import { BTN_PRIMARY, ErrorNote, FOCUS } from '@/components/resident/ui';
import { spotLines } from '@/components/resident/helpers';
import { useLocation } from '@/components/resident/useLocation';
import { useResident } from '@/components/resident/useResident';
import { DOG_PARKS } from '@/lib/geo/dogParks';
import { leavePhoto } from '@/lib/ui/pendingPhoto';

export default function ResidentHome() {
  const router = useRouter();
  const { store } = useResident();
  const loc = useLocation();
  const [tags, setTags] = useState<PublicTag[]>([]);
  const [now, setNow] = useState('');
  const [failed, setFailed] = useState(false);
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
    if (park) return { title: park.name, line: `Drop-off · ${park.where}` };
    const tag = tags.find((t) => t.id === selected);
    return tag ? spotLines(tag, now) : null;
  }, [selected, tags, now]);

  return (
    <main className="flex h-dvh flex-col">
      <header className="on-brand flex items-center justify-between gap-4 bg-brand px-5 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] text-on-brand">
        <h1><span role="img" aria-label="WSTED" className="wsted-mark block h-[46px] w-[48px]" /></h1>
        <AdminButton store={store} />
      </header>

      <section aria-label="Map" className="relative min-h-0 flex-1">
        <ResidentMap tags={tags} parks={DOG_PARKS} user={loc.point} selected={selected} onSelect={setSelected} onLocate={loc.locate} className="absolute inset-0" />
        <div className="absolute inset-x-3 top-3 z-10 flex flex-col gap-2" aria-live="polite">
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
        <ul aria-label="What the marks mean" className="pointer-events-none absolute bottom-8 left-3 z-10 flex h-9 items-center gap-3 rounded-full border border-rule bg-card px-3.5 text-xs font-medium">
          <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-full bg-ink" />Waste</li>
          <li className="flex items-center gap-1.5"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="var(--quiet)" strokeWidth="1.8"><circle cx="8" cy="8" r="7" /><path d="M4.8 8.3l2.2 2.2 4-4.6" /></svg>Cleaned</li>
          <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-[3px] border-2 border-ink" />Dog park</li>
        </ul>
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
