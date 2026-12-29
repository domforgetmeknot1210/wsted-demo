'use client';
// One profile that logs and cleans. A switch at the top, the map behind, one large camera button within thumb reach.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CleanSheet } from '@/components/crew/CleanSheet';
import { CodeForm } from '@/components/crew/CodeForm';
import { CrewMap } from '@/components/crew/CrewMap';
import { LogSheet } from '@/components/crew/LogSheet';
import { RoundBar } from '@/components/crew/RoundBar';
import { FOCUS, PILL } from '@/components/resident/ui';
import { useLocation } from '@/components/resident/useLocation';
import { useStore } from '@/components/useStore';
import type { CrewRounds, CrewSpot, Point, Profile, Zone } from '@/lib/data/types';
import { nearestFirst } from '@/lib/rules/crew';
import { SHOW_BUILDINGS } from '@/lib/ui/features';
import { liveReload } from '@/lib/ui/liveReload';

type Mode = 'log' | 'clean';
const MODE_KEY = 'wsted.crewMode';
const readMode = (): Mode => { try { return localStorage.getItem(MODE_KEY) === 'clean' ? 'clean' : 'log'; } catch { return 'log'; } };

export default function CrewPage() {
  const store = useStore();
  const loc = useLocation();
  const [me, setMe] = useState<Profile | null>(null);
  const [checked, setChecked] = useState(false);
  const [offline, setOffline] = useState(false);
  const [mode, setMode] = useState<Mode>('log');
  const [spots, setSpots] = useState<CrewSpot[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [number, setNumber] = useState<number | null>(null);
  const [rounds, setRounds] = useState<CrewRounds | null>(null);
  const [now, setNow] = useState('');
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [pin, setPin] = useState<Point | null>(null); // tapped on the map when the phone can't find itself

  // A number already chalked, with its photo still to send. The other side waits, or it would chalk the same one again.
  const [logging, setLogging] = useState<number | null>(null);
  const [cleaning, setCleaning] = useState<number | null>(null);
  const [cleanUnsent, setCleanUnsent] = useState(false); // any after photo still to send, chalked by this phone or not
  const [leaving, setLeaving] = useState(false);

  const signedIn = useRef(false);
  const check = useCallback(async () => {
    if (!store) return;
    try {
      const who = await store.getCrewMember();
      // A new tab starts as this phone's own resident, so it takes the crew account up again.
      if (who) await store.signInAs(who.id);
      signedIn.current = !!who;
      setMe(who); setMode(readMode()); setOffline(false);
    } catch { setOffline(true); }
    setChecked(true);
  }, [store]);
  useEffect(() => { const t = setTimeout(check, 0); return () => clearTimeout(t); }, [check]);

  const load = useCallback(async () => {
    if (!store || !signedIn.current) return;
    try {
      const [s, z, n, r] = await Promise.all([store.listCrewSpots(), store.listZones(), store.getCrewNumber(), SHOW_BUILDINGS ? store.getCrewRounds() : null]);
      setSpots(s); setRounds(r); setZones(z); setNumber(n); setNow(new Date().toISOString()); setFailed(false);
    } catch (e) {
      // Removed from the crew, or given a new code: back to the sign-in.
      if (['forbidden', 'passcode_required'].includes((e as { code?: string }).code ?? '')) { signedIn.current = false; setMe(null); } else setFailed(true);
    }
  }, [store]);
  useEffect(() => { if (store && me) return liveReload(store, ['tags'], load); }, [store, me, load]);

  const here = loc.point ?? pin;
  const sorted = useMemo(() => nearestFirst(spots, here), [spots, here]);
  const loaded = now !== '';
  const zoneName = (id: string) => zones.find((z) => z.id === id)?.name ?? '';

  function pick(m: Mode) {
    setMode(m); setChosen(null);
    try { localStorage.setItem(MODE_KEY, m); } catch { /* private browsing: it opens on Log next time */ }
  }
  async function leave() {
    setLeaving(false);
    if (!store) return;
    try { await store.leaveCrew(); signedIn.current = false; setMe(null); } catch { setFailed(true); }
  }

  if (!store || !checked) return <main className="min-h-dvh p-6 text-quiet"><p role="status">Loading…</p></main>;
  if (!me) return <CodeForm store={store} offline={offline} onRetry={check} onSignedIn={check} />;

  return (
    <main className="fixed inset-0 mx-auto w-full max-w-md overflow-hidden bg-rule">
      <CrewMap spots={spots} here={here} selected={chosen} onSpot={(id) => { pick('clean'); setChosen(id); }} onPlace={loc.point ? undefined : setPin} className="absolute inset-0" />
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-3 px-5 pt-[max(0.875rem,env(safe-area-inset-top))] *:pointer-events-auto">
        <div className="flex items-center justify-between">
          <span role="img" aria-label="WSTED" className="wsted-mark h-[46px] w-[48px]" />
          <button type="button" onClick={() => setLeaving(true)} aria-label={`${me.displayName}, sign out`} className={`${PILL} ${FOCUS}`}>{me.displayName} · Sign out</button>
        </div>
        <h1 className="sr-only">Crew</h1>
        <div role="group" aria-label="Mode" className="frost grid grid-cols-2 rounded-full p-[5px]">
          {(['log', 'clean'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => pick(m)} className={`h-12 rounded-full text-[17px] font-semibold tracking-tight ${FOCUS} ${mode === m ? 'bg-ink text-card' : ''}`}>
              {m === 'log' ? 'Log' : `Clean${spots.length ? ` · ${spots.length}` : ''}`}
            </button>
          ))}
        </div>
        {rounds && <RoundBar store={store} rounds={rounds} onChange={load} />}
        {failed && (
          <div role="alert" className="frost flex items-center gap-3 rounded-3xl py-2 pl-4 pr-2 text-sm">
            <p className="flex-1"><span className="font-semibold">Problem: </span>{loaded ? 'couldn’t refresh. This is the last list that loaded.' : 'couldn’t load the spots. Check your signal.'}</p>
            <button type="button" onClick={load} className={`h-11 shrink-0 rounded-full bg-ink px-4 font-semibold text-card ${FOCUS}`}>Try again</button>
          </div>
        )}
      </header>
      <section className="absolute inset-x-0 bottom-0 z-10 flex max-h-[62dvh] flex-col overflow-y-auto rounded-t-[36px] bg-card px-5 pb-[max(1.125rem,env(safe-area-inset-bottom))] pt-5 shadow-[0_-10px_34px_rgba(0,0,0,0.14)]" aria-label={mode === 'log' ? 'Log' : 'Clean'}>
        {/* Both stay mounted, so a photo that is still sending survives a look at the other side. */}
        <div hidden={mode !== 'log'}><LogSheet store={store} roundId={rounds?.open?.id} takenBy={cleaning} onWaiting={setLogging} number={number} failed={failed} place={here ? 'ok' : loc.status} here={here} pinned={!loc.point && !!pin} demo={loc.source === 'demo'} onSaved={load} /></div>
        <div hidden={mode !== 'clean'}><CleanSheet store={store} roundId={rounds?.open?.id} takenBy={logging} onWaiting={setCleaning} onUnsent={setCleanUnsent} loaded={loaded} failed={failed} spots={sorted} chosen={chosen} onChoose={setChosen} number={number} here={here} now={now} zoneName={zoneName} onSaved={load} /></div>
      </section>
      {leaving && (
        <ConfirmDialog title="Sign out?" confirmLabel="Sign out" onClose={() => setLeaving(false)} onConfirm={leave}>
          {logging !== null || cleanUnsent ? 'A photo on this phone hasn’t been sent, and signing out loses it. ' : ''}You’ll need your code to sign in again.
        </ConfirmDialog>
      )}
    </main>
  );
}
