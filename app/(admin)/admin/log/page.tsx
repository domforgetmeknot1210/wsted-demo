'use client';
// Live log: every report, acceptance and cleanup as it happens, newest first. In the shared build, real
// reports from phones show up here within a second or two, with the reporter's photo for its first day.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BigTitle, CARD, NAV_SPACE } from '@/components/resident/ui';
import { useStore } from '@/components/useStore';
import type { DataStore } from '@/lib/data/DataStore';
import type { StatusEvent } from '@/lib/data/types';
import { DATA_KIND } from '@/lib/data';
import { activityLine, realCounts, type ActivityContext, type ActivityLine } from '@/lib/ui/activity';
import { liveReload } from '@/lib/ui/liveReload';

const WINDOW_HOURS = 24;
const SHOW = 150;
const BIG = 'text-[56px] font-bold leading-none tracking-[-0.05em]';
const MARK = 'rounded-full border border-ink px-2 text-xs font-semibold';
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
    return <img src={url} alt="Photo from the reporter" className="h-16 w-20 shrink-0 rounded-2xl object-cover" />;
  }
  return (
    <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded-2xl bg-ground px-1.5 text-center text-xs/[14px] text-quiet">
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
      const ev = await store.listEvents({ from, to });
      const ids = (of: (e: StatusEvent) => string) => [...new Set(ev.map(of))];
      const [tags, dropoffs, people, zones] = await Promise.all([
        store.listTags({ ids: ids((e) => e.subjectId) }), store.listDropoffs(), store.listProfiles(undefined, ids((e) => e.actorId)), store.listZones(),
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
    return liveReload(store, ['tags', 'dropoffs'], load);
  }, [store, load]);

  const lines: ActivityLine[] = useMemo(() => (ctx ? events.map((e) => activityLine(e, ctx)) : []), [events, ctx]);
  const shown = (realOnly ? lines.filter((l) => l.real) : lines).slice(0, SHOW);
  const { reports: realReports, cleaned: realCleaned } = realCounts(lines);

  return (
    <main className={`mx-auto flex w-full max-w-md lg:max-w-3xl flex-1 flex-col gap-3.5 px-5 pt-4 ${NAV_SPACE} lg:pb-10`}>
      <BigTitle second={`Last ${WINDOW_HOURS} hours`}>Live log</BigTitle>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col-reverse justify-end rounded-[28px] bg-ink px-[18px] pb-4 pt-3 text-card"><p className="text-sm font-semibold leading-snug text-[#D0D0D4]">Real reports · 24 h</p><p className={BIG}>{realReports}</p></div>
        <div className={`${CARD} flex flex-col-reverse justify-end px-[18px] pb-4 pt-3`}><p className="text-sm font-semibold leading-snug text-quiet">Real reports cleaned · 24 h</p><p className={BIG}>{realCleaned}</p></div>
      </div>
      <p className="text-sm text-quiet">Newest first. Rows marked Live come from real phones, and the rest is sample data. Tests and rejected reports are not in the counts. {DATA_KIND === 'supabase' ? 'This page updates by itself.' : 'You’re seeing this browser only.'}</p>
      <label className={`${CARD} flex min-h-[52px] cursor-pointer items-center justify-between gap-3 px-[18px] font-semibold`}>
        Real reports only
        <input type="checkbox" className="size-6 accent-ink" checked={realOnly} onChange={(e) => setRealOnly(e.target.checked)} />
      </label>

      {failed && <p role="alert" className="rounded-2xl border border-ink bg-card p-4 text-sm"><span aria-hidden="true">⚠︎ </span>Problem: couldn’t load the log. Check you’re viewing as Admin.</p>}
      {loaded && !failed && shown.length === 0 && (
        <p className={`${CARD} p-5`}>{realOnly ? 'No real reports in the last 24 hours yet. Report one from a phone and it appears here.' : 'Nothing in the last 24 hours.'}</p>
      )}

      {/* Says how many are new, instead of reading the whole list out each time it changes. */}
      <p role="status" className="sr-only">{fresh.size > 0 && `${fresh.size} new in the log since you opened it.`}</p>
      <ol className={`${CARD} flex flex-col divide-y divide-rule overflow-hidden`}>
        {shown.map((l, i) => {
          const newDay = i === 0 || day(shown[i - 1].at) !== day(l.at);
          return (
            <li key={l.id} className="flex flex-col">
              {newDay && <p className="px-[18px] pb-1 pt-4 text-[17px] font-bold tracking-tight">{day(l.at)}</p>}
              <div className={`flex items-start gap-3 px-[18px] py-3 ${fresh.has(l.id) ? 'bg-wash' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-semibold">{l.who}</span> {l.what}
                    {l.overdue && <span className="ml-2 font-semibold"><span aria-hidden="true">! </span>Overdue</span>}
                  </p>
                  {l.where && <p className="text-sm text-quiet">{l.where}</p>}
                  <p className="text-xs tabular-nums text-quiet">{time(l.at)}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
                    {l.live && <span className={MARK}>Live</span>}
                    {l.checkLocation && <span className={MARK}>Check location</span>}
                    {fresh.has(l.id) && <span className={MARK}>New</span>}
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
