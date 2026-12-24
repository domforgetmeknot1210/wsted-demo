'use client';
// More > Show test spots: one switch for everyone's map. Off until an admin turns it on.
import { useEffect, useState } from 'react';
import type { DataStore } from '@/lib/data/DataStore';
import type { TestSpots } from '@/lib/data/types';

export function TestSpotsSwitch({ store }: { store: DataStore }) {
  const [now, setNow] = useState<TestSpots | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const read = () => { store.getTestSpots().then((t) => { if (alive) setNow(t); }).catch(() => { if (alive) setProblem('Couldn’t read this setting. Check your signal.'); }); };
    const first = setTimeout(read, 0);
    const off = store.subscribe('tags', read);
    return () => { alive = false; clearTimeout(first); off(); };
  }, [store]);

  async function flip() {
    if (!now) return;
    setBusy(true); setProblem(null);
    try { await store.setTestSpots(!now.shown); setNow({ ...now, shown: !now.shown }); } catch { setProblem('Couldn’t save. Check your signal, then try again.'); }
    setBusy(false);
  }

  const on = !!now?.shown;
  const many = now ? `${now.count} test ${now.count === 1 ? 'spot' : 'spots'} ${on ? 'showing' : 'hidden'}` : '';
  return (
    <div className="px-3 pb-1">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <span id="test-spots" className="text-[17px] font-semibold tracking-tight">Show test spots</span>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="test-spots" disabled={!now || busy} onClick={flip}
          className="flex h-11 items-center rounded-full disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
          <span aria-hidden="true" className={`flex h-8 w-14 items-center rounded-full border-2 border-ink px-1 ${on ? 'justify-end bg-ink' : 'bg-card'}`}><span className={`size-5 rounded-full ${on ? 'bg-card' : 'bg-ink'}`} /></span>
        </button>
      </div>
      {now && (
        <>
          <p className="text-sm font-semibold">{on ? 'On for everyone.' : 'Off for everyone.'}</p>
          <p className="text-sm text-quiet">{on ? 'Every map shows them as dashed grey rings. They’re never in the count.' : 'Only real spots are on the map. People still see their own tests on their own phone.'}</p>
          <p className="py-1 text-sm font-semibold">{many}</p>
        </>
      )}
      {problem && <p role="alert" className="py-1 text-sm">{problem}</p>}
    </div>
  );
}
