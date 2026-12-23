'use client';
// The admin's two jobs: check that a new spot is real, then mark whether it is still there or cleaned up.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminMap } from '@/components/admin/AdminMap';
import { BeforePhoto } from '@/components/admin/BeforePhoto';
import { LoadFailed } from '@/components/admin/LoadFailed';
import { RatingPicker } from '@/components/admin/RatingPicker';
import { ageMinutes, COMMON_ERRORS, errorText } from '@/components/admin/helpers';
import { formatAgo } from '@/components/resident/helpers';
import { useStore } from '@/components/useStore';
import type { Tag, TagRating, Zone } from '@/lib/data/types';
import { adminLists } from '@/lib/rules/checks';
import { isTest } from '@/lib/rules/spots';
import { ratingWords } from '@/lib/ui/status';

type Tab = 'check' | 'street';
type Act = 'approve' | 'reject' | 'still' | 'cleaned' | 'test' | 'real';

const PAGE = 20;
const DAY_MIN = 24 * 60;
const YES = 'h-12 flex-1 rounded-[10px] border-2 border-action-edge bg-action px-3 font-semibold text-on-action disabled:opacity-40';
const NO = 'h-12 flex-1 rounded-[10px] border border-ink bg-card px-3 font-semibold disabled:opacity-40';
const DONE: Record<Act, string> = { approve: 'Approved.', reject: 'Rejected. It’s off the map.', still: 'Marked still there.', cleaned: 'Marked cleaned up.', test: 'Marked as a test. It’s out of the count.', real: 'Marked as real.' };
const NO_ZONES: Zone[] = [];

export default function AdminSpots() {
  const store = useStore();
  const [tab, setTab] = useState<Tab>('check');
  const [tags, setTags] = useState<Tag[]>([]);
  const [showTests, setShowTests] = useState(false);
  const [ratings, setRatings] = useState<Record<string, TagRating>>({});
  const [zones, setZones] = useState<Zone[]>([]);
  const [now, setNow] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const mapBox = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const [t, z, tests] = await Promise.all([store.listTags({ statuses: ['reported', 'open', 'overdue', 'assigned', 'on_site'] }), store.listZones(), store.getTestSpots().catch(() => ({ shown: false }))]);
      setNow(new Date().toISOString()); setTags(t); setZones(z); setShowTests(tests.shown); setLoaded(true); setFailed(false);
    } catch { setFailed(true); } // signed out mid-load: the shell shows its own notice instead of this page
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('tags', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  // Test spots leave the street with the switch under More. New ones still come up to check.
  const { toCheck, street } = useMemo(() => { const l = adminLists(tags); return { ...l, street: l.street.filter((t) => showTests || !isTest(t)) }; }, [tags, showTests]);
  // Crew stages mean nothing here while the crew side is parked, so every spot on this map looks open.
  const onMap = useMemo(() => street.map((t) => ({ ...t, status: 'open' as const })), [street]);
  // The spot picked on the map comes first.
  const rows = useMemo(() => (tab === 'check' ? toCheck : [...street].sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen))), [tab, toCheck, street, chosen]);

  /** Starts on Small and Easy, so a simple spot takes one tap. */
  const ratingOf = (t: Tag): TagRating => ratings[t.id] ?? { size: t.size ?? 'small', cleaning: t.cleaning ?? 'easy' };

  async function act(t: Tag, what: Act) {
    if (!store) return;
    const id = t.id;
    setBusyId(id); setNote('');
    setErrors((e) => { const n = { ...e }; delete n[id]; return n; });
    try {
      if (what === 'approve') await store.moderate(id, what, undefined, ratingOf(t));
      else if (what === 'reject') await store.moderate(id, what);
      else if (what === 'test' || what === 'real') await store.markTest(id, what === 'test');
      else if (what === 'still') await store.markStillThere(id);
      else await store.markCleaned(id);
      setNote(DONE[what]);
      await load();
    } catch (e) {
      setErrors((x) => ({ ...x, [id]: errorText(e, { ...COMMON_ERRORS, bad_transition: 'Someone already closed this one.' }, 'Couldn’t save. Check your signal, then try again.') }));
    }
    setBusyId(null);
  }

  const zoneName = (id: string) => zones.find((z) => z.id === id)?.name ?? 'Unknown area';
  const tabs: [Tab, string, number][] = [['check', 'To check', toCheck.length], ['street', 'On the street', street.length]];

  if (failed && !loaded) return <main className="mx-auto w-full max-w-md px-4 py-6"><LoadFailed onRetry={load} /></main>;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 px-4 py-4">
      <div role="group" aria-label="Lists" className="grid grid-cols-2 gap-1 rounded-full border border-ink bg-card p-1">
        {tabs.map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setShown(PAGE); setChosen(null); setNote(''); }}
            className={`h-11 rounded-full text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${tab === key ? 'bg-ink text-ground' : ''}`}>
            {label} {loaded ? count : ''}
          </button>
        ))}
      </div>
      <p role="status" className="sr-only">{note}</p>
      {failed && <p role="alert" className="rounded-xl border border-ink bg-card px-4 py-3 text-sm">Problem: couldn’t refresh. You’re seeing the last list that loaded.</p>}

      {tab === 'street' && street.length > 0 && (
        <div ref={mapBox} className="relative h-56 overflow-hidden rounded-xl border border-rule">
          <AdminMap tags={onMap} dropoffs={[]} zones={NO_ZONES} now={now} selected={chosen ? [chosen] : []} focus={street.find((t) => t.id === chosen)?.point} byRating onSelect={(ids) => setChosen(ids[0] === chosen ? null : ids[0])} className="absolute inset-0" />
        </div>
      )}

      {!loaded && <p className="label py-6">Loading…</p>}
      {loaded && rows.length === 0 && (
        <div className="rounded-xl border border-rule bg-card p-5">
          <p className="font-semibold">{tab === 'check' ? 'Nothing to check.' : 'Nothing on the street.'}</p>
          <p className="text-sm text-quiet">{tab === 'check' ? 'New spots land here as soon as someone logs them.' : 'Spots you approve show up here until they’re cleaned up.'}</p>
        </div>
      )}
      {tab === 'street' && rows.length > 0 && <p className="text-sm text-quiet">Longest since anyone looked comes first. Tap a mark to find its spot.</p>}

      <ul className="flex flex-col gap-3">
        {store && rows.slice(0, shown).map((t) => {
          const busy = busyId === t.id;
          const photo = tab === 'check' || (t.id === chosen && ageMinutes(t.createdAt, now) < DAY_MIN);
          return (
            <li key={t.id} className={`flex flex-col gap-3 rounded-xl border bg-card p-3 ${t.id === chosen ? 'border-2 border-ink' : 'border-rule'}`}>
              {photo && <BeforePhoto store={store} tagId={t.id} />}
              <div className="flex items-start justify-between gap-3 px-1">
                <div>
                  <p className="text-lg font-semibold">{zoneName(t.zoneId)}</p>
                  <p className="text-sm text-quiet">{tab === 'street' && ratingWords(t) ? `${ratingWords(t)}. ` : ''}Logged {formatAgo(t.createdAt, now)}</p>
                  {isTest(t) && <p className="text-sm font-semibold">Test spot, not in the count</p>}
                  {tab === 'street' && <p className="text-sm text-quiet">{t.stillThereAt ? `Still there ${formatAgo(t.stillThereAt, now)}` : 'Not looked at since'}</p>}
                </div>
                {tab === 'check' && <button type="button" disabled={busy} onClick={() => act(t, isTest(t) ? 'real' : 'test')} className="h-11 shrink-0 rounded-lg px-2 text-sm font-semibold underline underline-offset-4 disabled:opacity-40">{isTest(t) ? 'Not a test' : 'Mark as test'}</button>}
                {tab === 'street' && (
                  <button type="button" aria-pressed={t.id === chosen} onClick={() => { setChosen(t.id); mapBox.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }} className="h-11 shrink-0 rounded-lg px-2 text-sm font-semibold underline underline-offset-4">Show on map</button>
                )}
              </div>
              {tab === 'check' && <RatingPicker value={ratingOf(t)} onChange={(r) => setRatings((x) => ({ ...x, [t.id]: r }))} />}
              <div className="flex gap-3">
                <button type="button" disabled={busy} onClick={() => act(t, tab === 'check' ? 'reject' : 'still')} className={NO}>{tab === 'check' ? 'Reject' : 'Still there'}</button>
                <button type="button" disabled={busy} onClick={() => act(t, tab === 'check' ? 'approve' : 'cleaned')} className={YES}>{tab === 'check' ? 'Approve' : 'Cleaned up'}</button>
              </div>
              {errors[t.id] && <p role="alert" className="px-1 text-sm">{errors[t.id]}</p>}
            </li>
          );
        })}
      </ul>
      {rows.length > shown && <button type="button" onClick={() => setShown((n) => n + PAGE)} className={`${NO} flex-none`}>Show more</button>}
    </main>
  );
}
