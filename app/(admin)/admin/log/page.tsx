'use client';
// Live log: every report, acceptance and cleanup as it happens, newest first. In the shared build, real
// reports from phones show up here within a second or two, with the reporter's photo for its first day.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@/components/useStore';
import type { DataStore } from '@/lib/data/DataStore';
import type { StatusEvent } from '@/lib/data/types';
import { DATA_KIND } from '@/lib/data';
import { activityLine, type ActivityContext, type ActivityLine } from '@/lib/ui/activity';

const WINDOW_HOURS = 24;
const SHOW = 150;
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const day = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

function ReportPhoto({ store, tagId, at }: { store: DataStore; tagId: string; at: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'none' | 'expired'>('loading');
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    store.listPhotos({ tagId }).then((photos) => {
      const blob = photos.find((p) => p.kind === 'before')?.blob;
      if (!alive) return;
      if (blob) { made = URL.createObjectURL(blob); setUrl(made); setState('ready'); }
      else setState(Date.now() - Date.parse(at) > WINDOW_HOURS * 3_600_000 ? 'expired' : 'none');
    }).catch(() => { if (alive) setState('none'); });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [store, tagId, at]);
  if (state === 'ready' && url) {
    // eslint-disable-next-line @next/next/no-img-element -- a blob: object URL
    return <img src={url} alt="Photo from the reporter" className="h-16 w-20 shrink-0 rounded-md border border-rule object-cover" />;
  }
  return (
    <div className="label flex h-16 w-20 shrink-0 items-center justify-center rounded-md border border-dashed border-rule px-1 text-center">
      {state === 'loading' ? '…' : state === 'expired' ? 'Photo removed after 1 day' : 'No photo'}
    </div>
  );
}

export default function LiveLogPage() {
  const store = useStore();
  const [events, setEvents] = useState<StatusEvent[]>([]);
  const [ctx, setCtx] = useState<ActivityContext | null>(null);
  const [realOnly, setRealOnly] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const firstIds = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const to = new Date(Date.now() + 60_000).toISOString();
      const from = new Date(Date.now() - WINDOW_HOURS * 3_600_000).toISOString();
      const [ev, tags, dropoffs, people, zones] = await Promise.all([
        store.listEvents({ from, to }), store.listTags(), store.listDropoffs(), store.listProfiles(), store.listZones(),
      ]);
      const sorted = [...ev].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
      if (firstIds.current === null) firstIds.current = new Set(sorted.map((e) => e.id));
      else setFresh(new Set(sorted.filter((e) => !firstIds.current!.has(e.id)).map((e) => e.id)));
      setEvents(sorted);
      setCtx({
        tags: new Map(tags.map((t) => [t.id, t])), dropoffs: new Map(dropoffs.map((d) => [d.id, d])),
        people: new Map(people.map((p) => [p.id, p])), zones: new Map(zones.map((z) => [z.id, z])),
      });
      setFailed(false);
    } catch { setFailed(true); }
    setLoaded(true);
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    // One reload per burst of changes.
    let t: ReturnType<typeof setTimeout> | null = null;
    const off = store.subscribe('all', () => { if (t) clearTimeout(t); t = setTimeout(load, 300); });
    return () => { clearTimeout(first); if (t) clearTimeout(t); off(); };
  }, [store, load]);

  const lines: ActivityLine[] = useMemo(() => (ctx ? events.map((e) => activityLine(e, ctx)) : []), [events, ctx]);
  const shown = (realOnly ? lines.filter((l) => l.live) : lines).slice(0, SHOW);
  const realReports = lines.filter((l) => l.live && l.isReport).length;
  const realCleaned = lines.filter((l) => l.live && l.what.startsWith('cleaned')).length;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-3xl font-bold">Live log</h1>
        <span className="label">{DATA_KIND === 'supabase' ? 'Shared database · updates live' : 'This browser only'}</span>
      </div>
      <p className="text-quiet">Every report, acceptance and cleanup from the last {WINDOW_HOURS} hours, newest first. Rows marked LIVE come from real phones; the rest is generated demo data.</p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-rule bg-card p-4"><p className="label">Real reports · 24 h</p><p className="font-mono text-3xl tabular-nums">{realReports}</p></div>
        <div className="rounded-xl border border-rule bg-card p-4"><p className="label">Real reports cleaned · 24 h</p><p className="font-mono text-3xl tabular-nums">{realCleaned}</p></div>
        <div className="col-span-2 flex items-center rounded-xl border border-rule bg-card p-4 md:col-span-1">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-ink" checked={realOnly} onChange={(e) => setRealOnly(e.target.checked)} />
            Real reports only
          </label>
        </div>
      </div>

      {failed && <p role="alert" className="rounded-xl border border-ink bg-card p-4 text-sm"><span aria-hidden="true">⚠︎ </span>Problem: couldn’t load the log. Check you’re viewing as Admin.</p>}
      {loaded && !failed && shown.length === 0 && (
        <p className="rounded-xl border border-rule bg-card p-6">{realOnly ? 'No real reports in the last 24 hours yet. Report one from a phone and it appears here.' : 'Nothing yet. Press Reset demo.'}</p>
      )}

      <ol className="flex flex-col divide-y divide-rule rounded-xl border border-rule bg-card" aria-live="polite">
        {shown.map((l, i) => {
          const newDay = i === 0 || day(shown[i - 1].at) !== day(l.at);
          return (
            <li key={l.id} className="flex flex-col">
              {newDay && <p className="label bg-ground px-4 py-1.5">{day(l.at)}</p>}
              <div className={`flex items-start gap-3 px-4 py-3 ${fresh.has(l.id) ? 'bg-wash' : ''}`}>
                <span className="label w-20 shrink-0 pt-0.5 tabular-nums text-ink!">{time(l.at)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-semibold">{l.who}</span> {l.what}
                    {l.overdue && <span className="label ml-2 text-overdue!">Overdue</span>}
                  </p>
                  {l.where && <p className="label mt-0.5 truncate">{l.where}</p>}
                  <p className="mt-1 flex flex-wrap gap-1.5">
                    {l.live && <span className="label rounded border border-ink px-1.5 py-0.5 text-ink!">Live</span>}
                    {l.checkLocation && <span className="label rounded border border-ink bg-wash px-1.5 py-0.5 text-ink!">Check location</span>}
                    {fresh.has(l.id) && <span className="label rounded border border-ink px-1.5 py-0.5 text-ink!">New</span>}
                  </p>
                </div>
                {store && l.isReport && l.live && l.tagId && <ReportPhoto store={store} tagId={l.tagId} at={l.at} />}
              </div>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
