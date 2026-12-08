'use client';
// A1 live map and A2 dispatch. Numbers are demo data until the Supabase build.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminMap, type SelectMode } from '@/components/admin/AdminMap';
import { DispatchPanel, type TagFailure } from '@/components/admin/DispatchPanel';
import { fmtMin, isDispatchable, jobLoad, pct, periodFor, pickContractor } from '@/components/admin/helpers';
import { useStore } from '@/components/useStore';
import type { Dropoff, Profile, Tag, Zone } from '@/lib/data/types';
import type { Metrics } from '@/lib/rules/metrics';
import { RULES } from '@/lib/rules/config';

const REASONS: Record<string, string> = {
  bad_transition: 'No longer waiting for a crew (someone got there first).',
  forbidden: 'This contractor cannot take that tag.',
  not_found: 'Tag not found.',
};

export default function AdminLivePage() {
  const store = useStore();
  const [tags, setTags] = useState<Tag[]>([]);
  const [dropoffs, setDropoffs] = useState<Dropoff[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [contractors, setContractors] = useState<Profile[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [now, setNow] = useState('');
  const [loaded, setLoaded] = useState(false);

  const [selected, setSelected] = useState<string[]>([]);
  const [contractorId, setContractorId] = useState('');
  const [failures, setFailures] = useState<TagFailure[]>([]);
  const [doneNote, setDoneNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoAssign, setAutoAssign] = useState(false);

  const auto = useRef({ on: false, seen: new Set<string>(), running: false, again: false });

  const load = useCallback(async () => {
    if (!store) return;
    const t = new Date().toISOString();
    try {
      const [all, d, z, c, m] = await Promise.all([
        store.listTags(), store.listDropoffs(), store.listZones(), store.listProfiles('contractor'), store.metrics(periodFor('week', t)),
      ]);
      setNow(t); setTags(all); setDropoffs(d); setZones(z); setContractors(c); setMetrics(m);
      // Drop selections that are no longer waiting for a crew.
      const live = new Set(all.filter(isDispatchable).map((x) => x.id));
      setSelected((prev) => (prev.every((id) => live.has(id)) ? prev : prev.filter((id) => live.has(id))));
    } catch { /* signed out mid-load: the shell shows the sign-in notice */ }
    setLoaded(true);
  }, [store]);

  // Auto-assign: the admin tab hands new Open tags to an on-shift contractor in the zone.
  const runAuto = useCallback(async () => {
    const a = auto.current;
    if (!store || !a.on) return;
    if (a.running) { a.again = true; return; }
    a.running = true;
    try {
      do {
        a.again = false;
        const [all, pros] = await Promise.all([store.listTags({ statuses: ['open'] }), store.listProfiles('contractor')]);
        const everything = await store.listTags({ statuses: ['assigned', 'on_site'] });
        const load = jobLoad(everything);
        for (const t of all) {
          if (!a.on || a.seen.has(t.id)) continue;
          const pick = pickContractor(t, pros, load);
          if (!pick) continue; // nobody on shift in the zone yet: try again on the next change
          a.seen.add(t.id);
          try { await store.assignTag(t.id, pick.id); load.set(pick.id, (load.get(pick.id) ?? 0) + 1); } catch { /* someone else took it */ }
        }
      } while (a.again && a.on);
    } finally { a.running = false; }
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('all', () => { load(); runAuto(); });
    // In the browser build the admin tab runs the scheduled jobs (pg_cron does this in Supabase).
    const jobs = setInterval(() => { store.runOverdueScan().then(() => store.runClaimExpiry()).catch(() => {}); }, 60_000);
    return () => { clearTimeout(first); off(); clearInterval(jobs); };
  }, [store, load, runAuto]);

  function toggleAuto(on: boolean) {
    setAutoAssign(on);
    auto.current.on = on;
    // Tags already waiting when the toggle goes on are left for a person; only new ones are assigned.
    if (on) auto.current.seen = new Set(tags.filter((t) => t.status === 'open').map((t) => t.id));
  }

  function select(ids: string[], mode: SelectMode) {
    setDoneNote(null);
    setSelected((prev) => {
      if (mode === 'add') return [...new Set([...prev, ...ids])];
      return ids.reduce((acc, id) => (acc.includes(id) ? acc.filter((x) => x !== id) : [...acc, id]), prev);
    });
  }

  async function dispatch() {
    if (!store || !contractorId) return;
    setBusy(true);
    setFailures([]);
    setDoneNote(null);
    const fails: TagFailure[] = [];
    const ok: string[] = [];
    // One at a time: each assignment is its own state-machine step.
    for (const id of selected) {
      try { await store.assignTag(id, contractorId); ok.push(id); } catch (e) {
        const code = (e as { code?: string }).code ?? '';
        fails.push({ tagId: id, message: REASONS[code] ?? (e instanceof Error ? e.message : 'Could not dispatch.') });
      }
    }
    setSelected((prev) => prev.filter((id) => !ok.includes(id)));
    setFailures(fails);
    if (ok.length) setDoneNote(`Dispatched ${ok.length} ${ok.length === 1 ? 'tag' : 'tags'}.`);
    setBusy(false);
    load();
  }

  const mapTags = tags.filter((t) => ['open', 'overdue', 'assigned', 'on_site'].includes(t.status)
    || (t.status === 'cleaned' && t.cleanedAt && Date.parse(now) - Date.parse(t.cleanedAt) < RULES.cleanedFadeMinutes * 60_000));
  const onShiftCount = contractors.filter((c) => c.onShift).length;
  const empty = loaded && zones.length === 0;
  const tiles: [string, string, boolean?][] = metrics ? [
    ['Open now', String(metrics.openNow)],
    ['Overdue now', String(metrics.overdueNow), metrics.overdueNow > 0],
    ['Cleaned · 7 days', String(metrics.cleaned)],
    ['Median time to clean', fmtMin(metrics.medianMinutesToClean)],
    [`SLA met · ${RULES.overdueMinutes / 60} h`, pct(metrics.slaMet)],
  ] : [];

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-3xl font-bold">Williamsburg, live</h1>
        <span className="label">{zones.length} zones · {onShiftCount} {onShiftCount === 1 ? 'contractor' : 'contractors'} on shift · demo data</span>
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
              <span className={`label ${warn ? 'text-overdue!' : ''}`}>{k}{warn ? ' · needs a crew' : ''}</span>
              <span className={`font-mono text-3xl font-bold tabular-nums ${warn ? 'text-overdue' : ''}`}>{v}</span>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-stretch gap-5">
        <section className="relative h-[60vh] min-h-[420px] min-w-0 flex-[999_1_560px] overflow-hidden rounded-xl border border-rule" aria-label="Live map">
          <AdminMap tags={mapTags} dropoffs={dropoffs} zones={zones} now={now || '1970-01-01T00:00:00.000Z'} selected={selected} onSelect={select} className="absolute inset-0" />
          <div className="label absolute bottom-3 left-3 right-3 flex flex-wrap gap-x-3 gap-y-1 rounded-lg border border-rule bg-card px-3 py-2">
            <span className="text-ink!">● New, under {RULES.agingMinutes / 60} h</span>
            <span className="text-blue!">● Aging or crew assigned</span>
            <span className="text-overdue!">◉ Overdue, past {RULES.overdueMinutes / 60} h</span>
            <span className="text-quiet!">• Cleaned, last 24 h</span>
            <span className="text-ink!">□ Drop-off · ■ full · ☒ out of service</span>
            <span className="text-ink!">◯ Ring = selected</span>
          </div>
        </section>
        <DispatchPanel
          tags={tags} zones={zones} now={now} contractors={contractors} jobs={jobLoad(tags)} selected={selected}
          contractorId={contractorId} failures={failures} doneNote={doneNote} busy={busy} autoAssign={autoAssign}
          onToggleTag={(id) => select([id], 'toggle')}
          onSelectOverdue={() => select(tags.filter((t) => t.status === 'overdue').map((t) => t.id), 'add')}
          onClear={() => { setSelected([]); setFailures([]); setDoneNote(null); }}
          onPickContractor={setContractorId} onDispatch={dispatch} onAutoAssign={toggleAuto}
        />
      </div>
    </main>
  );
}
