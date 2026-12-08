'use client';
import { useCallback, useEffect, useState } from 'react';
import { TagMap } from '@/components/TagMap';
import { RoleSwitcher } from '@/components/RoleSwitcher';
import { useStore } from '@/components/useStore';
import type { Dropoff, Profile, PublicTag, Zone } from '@/lib/data/types';
import type { Metrics } from '@/lib/rules/metrics';

const fmtMin = (m: number | null) => (m === null ? '–' : m < 60 ? `${Math.round(m)} m` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} m`);
const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);

export default function AdminLivePage() {
  const store = useStore();
  const [me, setMe] = useState<Profile | null>(null);
  const [map, setMap] = useState<{ tags: PublicTag[]; dropoffs: Dropoff[] }>({ tags: [], dropoffs: [] });
  const [zones, setZones] = useState<Zone[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [now, setNow] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    const t = new Date().toISOString();
    const week = { from: new Date(Date.parse(t) - 7 * 864e5).toISOString(), to: t };
    const [m, z, mt, who] = await Promise.all([store.listPublicMap(), store.listZones(), store.metrics(week), store.whoami()]);
    setNow(t); setMap(m); setZones(z); setMetrics(mt); setMe(who);
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('all', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  async function reset() {
    if (!store) return;
    setBusy(true);
    await store.resetDemo();
    await store.signInAs('admin');
    await load();
    setBusy(false);
  }

  const empty = zones.length === 0;
  const tiles: [string, string, boolean?][] = metrics ? [
    ['Open now', String(metrics.openNow)],
    ['Overdue now', String(metrics.overdueNow), true],
    ['Cleaned · 7 days', String(metrics.cleaned)],
    ['Median time to clean', fmtMin(metrics.medianMinutesToClean)],
    ['SLA met · 6 h', pct(metrics.slaMet)],
  ] : [];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-rule bg-card px-6 py-3 md:px-8">
        <div className="flex items-center gap-6">
          <span className="font-mono text-base font-bold tracking-[0.08em]">WSTED OPS</span>
          <nav className="flex gap-1 text-sm">
            <span className="rounded-lg bg-ink px-3 py-2 font-semibold text-ground">Live</span>
            <span className="px-3 py-2 text-quiet">Heat maps · Phase 2</span>
          </nav>
        </div>
        <div className="flex items-end gap-4">
          <button onClick={reset} disabled={!store || busy} className="h-11 rounded-lg border border-ink px-4 text-sm font-semibold disabled:opacity-40">
            {busy ? 'Resetting…' : 'Reset demo'}
          </button>
          <RoleSwitcher />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-6 py-6 md:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-3xl font-bold">Williamsburg, live</h1>
          <span className="label">{me ? `Signed in as ${me.displayName} (${me.role})` : 'Not signed in'} · demo data</span>
        </div>

        {empty ? (
          <div className="rounded-xl border border-rule bg-card p-8">
            <p className="text-lg font-semibold">No demo data yet.</p>
            <p className="mt-1 text-quiet">Press Reset demo to load two weeks of Williamsburg sample data.</p>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
            {tiles.map(([k, v, warn]) => (
              <div key={k} className={`flex flex-col gap-1 rounded-xl border bg-card p-4 ${warn ? 'border-overdue' : 'border-rule'}`}>
                <span className={`label ${warn ? 'text-overdue!' : ''}`}>{k}</span>
                <span className={`text-3xl font-bold tabular-nums ${warn ? 'text-overdue' : ''}`}>{v}</span>
              </div>
            ))}
          </div>
        )}

        <section className="relative min-h-[520px] flex-1 overflow-hidden rounded-xl border border-rule">
          <TagMap tags={map.tags} dropoffs={map.dropoffs} zones={zones} now={now || "1970-01-01T00:00:00.000Z"} className="absolute inset-0" />
          <div className="label absolute bottom-3 left-3 flex flex-wrap gap-3 rounded-lg border border-rule bg-card px-3 py-2">
            <span className="text-ink!">● New</span><span className="text-blue!">● Aging or assigned</span>
            <span className="text-overdue!">● Overdue</span><span className="text-ink!">■ Drop-off (filled = full)</span>
          </div>
        </section>
      </main>
    </div>
  );
}
