'use client';
// R4 (public map, no photos) and the way into R1. Two jobs: see where waste is, and log it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Bounds, PublicTag } from '@/lib/data/types';
import { lazyMap } from '@/components/lazyMap';
import { MapKey } from '@/components/resident/MapKey';
import { SpotList } from '@/components/resident/SpotList';
import { PhotoButton, PlusIcon } from '@/components/resident/PhotoButton';
import { WasteCard } from '@/components/resident/WasteCard';
import { BTN_PRIMARY, NavBar, CloseIcon, ErrorNote, FOCUS, PILL, TopBar } from '@/components/resident/ui';
import { placeName, spotAbout, spotLines, spotTitle } from '@/components/resident/helpers';
import { useLocation } from '@/components/resident/useLocation';
import { useResident } from '@/components/resident/useResident';
import { DOG_PARKS } from '@/lib/geo/dogParks';
import { inNeighborhood } from '@/lib/geo/neighborhood';
import { countWaste } from '@/lib/rules/spots';
import { leavePhoto } from '@/lib/ui/pendingPhoto';
import { liveReload } from '@/lib/ui/liveReload';

const ResidentMap = lazyMap(() => import('@/components/resident/ResidentMap').then((m) => m.ResidentMap));

export default function ResidentHome() {
  const router = useRouter();
  const { store } = useResident();
  const loc = useLocation();
  const [tags, setTags] = useState<PublicTag[]>([]);
  const [now, setNow] = useState('');
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<Bounds | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [keyOpen, setKeyOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const m = await store.listPublicMap();
      setNow(new Date().toISOString()); setTags(m.tags); setFailed(false);
    } catch { setFailed(true); }
  }, [store]);

  useEffect(() => {
    if (!store) return;
    return liveReload(store, ['tags'], load);
  }, [store, load]);

  // The card for the mark that was tapped. A spot that has left the map takes its card along.
  const card = useMemo(() => {
    if (!selected) return null;
    const park = DOG_PARKS.find((p) => p.id === selected);
    if (park) return { title: 'Drop-off', place: '', about: park.name, line: park.where };
    const tag = tags.find((t) => t.id === selected);
    if (!tag) return null;
    const { title, line } = spotLines(tag, now);
    // "Logged 2 h ago" is the title of a plain spot there, and part of the line for one to steer clear of.
    return { title: spotTitle(tag), place: placeName(tag.point), about: spotAbout(tag), line: tag.test || tag.steerClear ? line : `${title}. ${line}.` };
  }, [selected, tags, now]);

  // Around the resident when they are in the area, otherwise the part of the map they are looking at.
  const near = !!loc.point && inNeighborhood(loc.point);
  const spots = useMemo(() => {
    if (!now) return null; // nothing has loaded yet, which is not the same as nothing there
    if (near && loc.point) return countWaste(tags, { here: loc.point });
    return view ? countWaste(tags, { view }) : null;
  }, [now, near, loc.point, tags, view]);

  return (
    <main className="relative h-dvh overflow-hidden">
      {/* Shows once a keyboard reaches it; a screen reader always finds it. */}
      <button type="button" onClick={() => setListOpen(true)} className={`${PILL} ${FOCUS} fixed left-1/2 top-[max(0.875rem,env(safe-area-inset-top))] z-30 -translate-x-1/2 not-focus:sr-only`}>Spots as a list</button>
      <div className="absolute inset-0">
        <ResidentMap tags={tags} parks={DOG_PARKS} user={loc.point} selected={selected} onSelect={setSelected} onLocate={loc.locate} onView={setView} onKey={() => setKeyOpen(true)} className="absolute inset-0" />
      </div>

      {/* Fades the streets out behind the heading. It lets touches through to the map. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-64 bg-linear-to-b from-ground from-60% to-ground/0" />
      <TopBar />
      <div className="pointer-events-none relative z-10 flex flex-col gap-3 px-5 pt-4">
        {spots === null ? <h1 className="sr-only">Map</h1> : <WasteCard spots={spots} near={near} />}
        <div aria-live="polite">
          {failed && <ErrorNote>Couldn’t load the map. Check your signal. It tries again when something changes.</ErrorNote>}
        </div>
      </div>

      <NavBar current="map">
        <div aria-live="polite">
          {card && (
            <div className="flex items-start justify-between gap-3 rounded-[34px] bg-card py-6 pl-[22px] pr-[18px] shadow-[0_14px_44px_rgba(0,0,0,0.18)]">
              <div>
                <h2 className="text-[clamp(30px,9.5vw,40px)] font-bold leading-none tracking-[-0.045em]">{card.title}{card.place && <span className="block text-quiet"> {card.place}</span>}</h2>
                {card.about && <p className="mt-4 font-medium">{card.about}</p>}
                <p className={`text-quiet ${card.about ? '' : 'mt-4'}`}>{card.line}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close" className={`flex size-11 shrink-0 items-center justify-center rounded-full bg-ground ${FOCUS}`}><CloseIcon /></button>
            </div>
          )}
        </div>
        <PhotoButton className={BTN_PRIMARY} onPhoto={(f) => { leavePhoto(f); router.push('/r/report'); }}><PlusIcon />Log waste</PhotoButton>
      </NavBar>
      {listOpen && <SpotList tags={tags} here={near ? loc.point : null} now={now} onPick={setSelected} onClose={() => setListOpen(false)} />}
      {keyOpen && <MapKey tests={tags.some((t) => t.test)} onClose={() => setKeyOpen(false)} />}
    </main>
  );
}
