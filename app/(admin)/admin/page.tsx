'use client';
// The admin's two jobs: check that a new spot is real, one at a time, then mark whether it is still there or cleaned up.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AfterPhoto, useAfterPhoto } from '@/components/admin/AfterPhoto';
import { AdminMap } from '@/components/admin/AdminMap';
import { BeforePhoto } from '@/components/admin/BeforePhoto';
import { ApprovedNote, CityNote } from '@/components/admin/CityNote';
import { CityRequest } from '@/components/admin/CityRequest';
import { LoadFailed } from '@/components/admin/LoadFailed';
import { PhotoCheckCard } from '@/components/admin/PhotoCheckCard';
import { RatingPicker } from '@/components/admin/RatingPicker';
import { atBuilding, BuildingFilter, draftLabels, LABEL_ERRORS, labelDraft, LabelFields, labelWords, sameLabels, type LabelDraft } from '@/components/admin/SpotLabels';
import { ageMinutes, COMMON_ERRORS, errorText } from '@/components/admin/helpers';
import { formatAgo } from '@/components/resident/helpers';
import { CARD, FOCUS, NAV_SPACE, PILL, SpotIcon } from '@/components/resident/ui';
import { useStore } from '@/components/useStore';
import type { Building, Tag, TagRating, Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { adminLists } from '@/lib/rules/checks';
import { missingRating, type PhotoCheck } from '@/lib/rules/photoCheck';
import { cleanRating, isTest } from '@/lib/rules/spots';
import { PHOTO_CHECK_SAMPLES } from '@/lib/ui/features';
import { CLEANING_NOTES, ratingWords, SIZE_NOTES } from '@/lib/ui/status';
import { spotMark } from '@/lib/ui/spots';
import { useWide } from '@/lib/ui/useWide';
import { SHOW_BUILDINGS } from '@/lib/ui/features';
import { liveReload } from '@/lib/ui/liveReload';

type Tab = 'check' | 'street';
type Act = 'approve' | 'reject' | 'still' | 'cleaned' | 'test' | 'real' | 'label' | 'unfile';

const PAGE = 20;
const YES = `h-[52px] flex-1 rounded-full bg-ink px-3 text-[17px] font-semibold tracking-tight text-card shadow-[0_8px_22px_rgba(0,0,0,0.22)] disabled:opacity-40 ${FOCUS}`;
const NO = `h-[52px] flex-1 rounded-full bg-[#E6E6EA] px-3 text-[17px] font-semibold tracking-tight disabled:opacity-40 ${FOCUS}`;
const SMALL = `h-11 shrink-0 rounded-full px-1.5 text-sm font-semibold sm:px-2 disabled:opacity-40 ${FOCUS}`;
/** On a large screen the list scrolls inside the panel, under the headings. */
const SCROLL = 'lg:-mx-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-5 lg:pb-5';
/** The photo of a spot to check, or the map in its place. Short enough that Approve fits on most phones. */
const MEDIA = PHOTO_CHECK_SAMPLES ? 'h-[clamp(170px,calc(100dvh-644px),304px)]' : 'h-[clamp(190px,calc(100dvh-474px),304px)]';
const DONE: Record<Act, string> = { approve: 'Approved.', reject: 'Rejected. It’s off the map.', still: 'Marked still there.', cleaned: 'Marked cleaned up.', test: 'Marked as a test. It’s out of the count.', real: 'Marked as real.', label: 'Labels saved.', unfile: 'Taken off the 311 list.' };
const NO_ZONES: Zone[] = [];

export default function AdminSpots() {
  const store = useStore();
  const [tab, setTab] = useState<Tab>('check');
  const [tags, setTags] = useState<Tag[]>([]);
  const [showTests, setShowTests] = useState(false);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [labels, setLabels] = useState<Record<string, LabelDraft>>({});
  const [labelling, setLabelling] = useState<string | null>(null); // the spot whose number and building are being written
  const [at, setAt] = useState(''); // the building filter
  const after = useAfterPhoto();
  const [ratings, setRatings] = useState<Record<string, Partial<TagRating>>>({});
  const [checks, setChecks] = useState<Record<string, PhotoCheck | null>>({}); // no entry: still looking
  const [approved, setApproved] = useState<Tag | null>(null);
  const [filing, setFiling] = useState<{ tag: Tag; start: 'details' | 'file' } | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [now, setNow] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [where, setWhere] = useState(false); // on a phone, the map in place of the photo
  const [shown, setShown] = useState(PAGE);
  const wide = useWide();
  const mapBox = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const [t, z, tests, b] = await Promise.all([store.listTags({ statuses: ['reported', 'open', 'overdue', 'assigned', 'on_site'] }), store.listZones(), store.getTestSpots().catch(() => ({ shown: false })), SHOW_BUILDINGS ? store.listBuildings().catch(() => null) : null]);
      setNow(new Date().toISOString()); setTags(t); setZones(z); if (b) setBuildings(b); setShowTests(tests.shown); setLoaded(true); setFailed(false);
    } catch { setFailed(true); } // signed out mid-load: the shell shows its own notice instead of this page
  }, [store]);

  useEffect(() => {
    if (!store) return;
    return liveReload(store, ['tags'], load);
  }, [store, load]);

  // Test spots leave the street with the switch under More. New ones still come up to check.
  const { toCheck, street } = useMemo(() => { const l = adminLists(tags); return { ...l, street: l.street.filter((t) => showTests || !isTest(t)) }; }, [tags, showTests]);
  // Crew stages mean nothing here while the crew side is parked, so every spot on this map looks open.
  // Skipped spots go to the back, the last one skipped at the very end. The spot picked on the map comes first.
  const rows = useMemo(() => (tab === 'check'
    ? [...toCheck].sort((a, b) => skipped.indexOf(a.id) - skipped.indexOf(b.id))
    : atBuilding(street, at).sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen))), [tab, toCheck, street, chosen, skipped, at]);
  const first: Tag | undefined = rows[0];

  const checkId = PHOTO_CHECK_SAMPLES && tab === 'check' ? first?.id : undefined;
  useEffect(() => {
    if (!store || !checkId) return;
    let alive = true;
    store.checkPhoto(checkId).catch(() => null).then((c) => { if (alive) setChecks((x) => ({ ...x, [checkId]: c })); });
    return () => { alive = false; };
  }, [store, checkId]);

  /**
   * Starts on Small and Easy, so a simple spot takes one tap. With the photo check it starts on what the check suggests,
   * and on nothing where it can't tell: then the admin has to pick.
   */
  const ratingOf = (t: Tag): Partial<TagRating> => (PHOTO_CHECK_SAMPLES
    ? { size: ratings[t.id]?.size ?? checks[t.id]?.size, cleaning: ratings[t.id]?.cleaning ?? checks[t.id]?.cleaning }
    : { size: t.size ?? 'small', cleaning: t.cleaning ?? 'easy', ...ratings[t.id] });
  const ratingNote = (t: Tag) => {
    const r = ratingOf(t), mine = ratings[t.id], c = checks[t.id];
    const suggested = (!mine?.size && c?.size) || (!mine?.cleaning && c?.cleaning);
    const notes = [r.size && SIZE_NOTES[r.size], r.cleaning && CLEANING_NOTES[r.cleaning]].filter(Boolean).join('. ');
    return notes && `${suggested ? 'Suggested. ' : ''}${notes}.`;
  };

  const labelsOf = (t: Tag): LabelDraft => labels[t.id] ?? labelDraft(t);

  // The spot being checked is drawn as it is rated so far.
  const onMap = (tab === 'check' ? (first ? [{ ...first, ...ratingOf(first) }] : []) : rows).map((t) => ({ ...t, status: 'open' as const }));
  const details = (t: Tag) => `${ratingWords(t) ? `${ratingWords(t)}. ` : ''}Logged ${formatAgo(t.createdAt, now)}.`;

  /** Keeps only what the admin changed, so the rest can still follow the photo check. */
  function rate(t: Tag, r: Partial<TagRating>) {
    const was = ratingOf(t);
    setRatings((x) => ({ ...x, [t.id]: { ...x[t.id], ...(r.size !== was.size ? { size: r.size } : {}), ...(r.cleaning !== was.cleaning ? { cleaning: r.cleaning } : {}) } }));
    setErrors((e) => { const n = { ...e }; delete n[t.id]; return n; });
  }

  async function act(t: Tag, what: Act) {
    if (!store) return;
    const id = t.id;
    const missing = what === 'approve' ? missingRating(ratingOf(t)) : '';
    if (missing) { setErrors((e) => ({ ...e, [id]: `Pick ${missing} first.` })); return; }
    setBusyId(id); setNote('');
    setErrors((e) => { const n = { ...e }; delete n[id]; return n; });
    try {
      if ((what === 'approve' || what === 'label') && !sameLabels(t, labelsOf(t))) await store.labelSpot(id, draftLabels(labelsOf(t)));
      if (what === 'approve') await store.moderate(id, what, undefined, cleanRating(ratingOf(t)) ?? undefined);
      else if (what === 'reject') await store.moderate(id, what);
      else if (what === 'test' || what === 'real') await store.markTest(id, what === 'test');
      else if (what === 'unfile') await store.saveCityRequest(id, null);
      else if (what === 'still') await store.markStillThere(id);
      else if (what === 'cleaned') {
        const shot = after.shot?.tagId === id ? after.shot : null;
        await (shot ? store.markCleaned(id, { photo: shot.file, point: await shot.here }) : store.markCleaned(id));
        if (shot) after.forget();
      }
      if (what === 'approve' || what === 'label') { setLabelling(null); setLabels((x) => { const n = { ...x }; delete n[id]; return n; }); }
      setNote(DONE[what]); setWhere(false);
      if (PHOTO_CHECK_SAMPLES && tab === 'check') window.scrollTo(0, 0); // the next photo, from its top
      setApproved(PHOTO_CHECK_SAMPLES && what === 'approve' ? { ...t, ...ratingOf(t), buildingId: labelsOf(t).buildingId || undefined } : null);
      await load();
    } catch (e) {
      setErrors((x) => ({ ...x, [id]: errorText(e, { ...COMMON_ERRORS, ...LABEL_ERRORS, bad_transition: 'Someone already closed this one.' }, 'Couldn’t save. Check your signal, then try again.') }));
    }
    setBusyId(null);
  }

  const zoneName = (id: string) => zones.find((z) => z.id === id)?.name ?? 'Unknown area';
  const tabs: [Tab, string, number][] = [['check', 'To check', toCheck.length], ['street', 'On the street', street.length]];
  const showMap = loaded && rows.length > 0 && (wide || (!filing && (tab === 'street' || where)));

  if (failed && !loaded) return <main className="mx-auto w-full max-w-md px-5 py-6"><LoadFailed onRetry={load} /></main>;

  // On a phone everything runs down the page. On a large screen the map fills the window and the rest sits in a panel on it.
  return (
    <main className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-2.5 px-5 pt-2 lg:mx-0 lg:max-w-none lg:p-0 ${NAV_SPACE}`}>
      {(showMap || wide) && (
        <div ref={mapBox} className={`relative order-2 w-full shrink-0 overflow-hidden rounded-[28px] bg-rule lg:fixed lg:inset-0 lg:h-auto lg:rounded-none ${tab === 'check' ? `${MEDIA} max-lg:[&_.maplibregl-ctrl-bottom-right]:mb-[4.75rem]` : 'h-[190px]'}`}>
          <AdminMap tags={onMap} dropoffs={[]} zones={NO_ZONES} now={now} selected={first && tab === 'street' ? [first.id] : []} focus={wide || chosen || tab === 'check' ? first?.point : undefined} byRating coveredLeft={wide ? 424 : 0} onSelect={(ids) => { if (tab === 'street') { setChosen(ids[0]); if (wide) list.current?.scrollTo({ top: 0 }); } }} className="absolute inset-0" />
        </div>
      )}
      <div className="contents lg:fixed lg:bottom-6 lg:left-6 lg:top-6 lg:z-10 lg:flex lg:w-[400px] lg:flex-col lg:gap-3.5 lg:overflow-hidden lg:rounded-[36px] lg:bg-ground/97 lg:px-5 lg:pt-[82px] lg:shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_18px_50px_rgba(0,0,0,0.18)]">
        <h1 className="sr-only">Spots</h1>
        {store && filing && (
          <CityRequest key={filing.tag.id} store={store} tag={filing.tag} zone={zoneName(filing.tag.zoneId)} start={filing.start} onClose={() => setFiling(null)}
            onSaved={async (words) => { setChosen(filing.tag.id); setTab('street'); setFiling(null); setApproved(null); setNote(words); await load(); }} />
        )}
        <div className={filing ? 'hidden' : 'contents'}>
        <div role="group" aria-label="Lists" className="display order-1 shrink-0">
          {tabs.map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setTab(key); setShown(PAGE); setChosen(null); setNote(''); setWhere(false); setApproved(null); }}
              className={`block min-h-11 w-full rounded-lg text-left ${FOCUS} ${tab === key ? '' : 'text-quiet'}`}>
              {label} {loaded && <sup className="top-[-0.95em] text-[0.4em] font-semibold tracking-normal">{count}</sup>}
            </button>
          ))}
        </div>
        <p role="status" className="sr-only">{note}</p>
        {failed && <p role="alert" className="order-1 rounded-2xl border border-ink bg-card px-4 py-3 text-sm">Problem: couldn’t refresh. You’re seeing the last list that loaded.</p>}

        {tab === 'street' && buildings.length > 0 && <div className="order-1 shrink-0"><BuildingFilter value={at} onChange={(v) => { setAt(v); setChosen(null); setShown(PAGE); }} buildings={buildings} /></div>}
        {store && approved && tab === 'check' && <ApprovedNote key={`approved-${approved.id}`} store={store} tag={approved} zone={zoneName(approved.zoneId)} onDraft={() => setFiling({ tag: approved, start: 'details' })} />}
        {!loaded && <p className="order-3 py-6 text-quiet">Loading…</p>}
        {loaded && rows.length === 0 && (
          <div className={`${CARD} order-3 p-5`}>
            <p className="text-[17px] font-semibold tracking-tight">{tab === 'check' ? 'Nothing to check.' : at ? 'Nothing on the street here.' : 'Nothing on the street.'}</p>
            <p className="text-sm text-quiet">{tab === 'check' ? 'New spots land here as soon as someone logs them.' : 'Spots you approve show up here until they’re cleaned up.'}</p>
          </div>
        )}

        {store && first && tab === 'check' && (
          <ul key={`check-${first.id}`} className={`order-3 flex flex-1 flex-col ${SCROLL}`}>
            <li className="flex flex-1 shrink-0 flex-col gap-3 lg:flex-none">
              {(wide || !where) && (
                <div className="relative shrink-0">
                  <BeforePhoto key={first.id} store={store} tagId={first.id} className={`${MEDIA} rounded-[28px]`} />
                  {!wide && labelling !== first.id && <button type="button" onClick={() => setLabelling(first.id)} className={`${PILL} absolute right-2.5 top-2.5 ${FOCUS}`}>{SHOW_BUILDINGS ? 'Number or building' : 'Number'}</button>}
                </div>
              )}
              <div className={`frost relative z-10 mx-2.5 flex items-center gap-1 rounded-[22px] py-2 pl-4 pr-2 ${where && !wide ? '-mt-[5.75rem]' : '-mt-[5.25rem]'}`}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-tight tracking-tight">{zoneName(first.zoneId)}</p>
                  <p className="text-xs">Logged {formatAgo(first.createdAt, now)}</p>
                  {isTest(first) && <p className="text-xs font-semibold">Test spot, not in the count</p>}
                </div>
                {!wide && <button type="button" onClick={() => setWhere(!where)} className={SMALL}>{where ? 'Photo' : 'Where'}</button>}
                <button type="button" disabled={busyId === first.id} aria-label={isTest(first) ? 'Not a test' : 'Mark as test'} onClick={() => act(first, isTest(first) ? 'real' : 'test')} className={SMALL}>{isTest(first) ? 'Not a test' : 'Test'}</button>
                {rows.length > 1 && <button type="button" onClick={() => { setSkipped((s) => [...s.filter((id) => id !== first.id), first.id]); setWhere(false); setApproved(null); if (PHOTO_CHECK_SAMPLES) window.scrollTo(0, 0); }} className={SMALL}>Skip</button>}
              </div>
              {PHOTO_CHECK_SAMPLES && <PhotoCheckCard check={checks[first.id]} tagId={first.id} />}
              <RatingPicker value={ratingOf(first)} note={PHOTO_CHECK_SAMPLES ? ratingNote(first) : undefined} onChange={(r) => rate(first, r)} />
              {(wide || labelling === first.id) && <LabelFields value={labelsOf(first)} onChange={(d) => setLabels((x) => ({ ...x, [first.id]: d }))} buildings={buildings} />}
              {errors[first.id] && <p role="alert" className="text-sm font-semibold">{errors[first.id]}</p>}
              <div className="mt-auto flex gap-2.5">
                <button type="button" disabled={busyId === first.id} onClick={() => act(first, 'reject')} className={NO}>Reject</button>
                <button type="button" disabled={busyId === first.id} onClick={() => act(first, 'approve')} className={YES}>Approve</button>
              </div>
            </li>
          </ul>
        )}

        {store && first && tab === 'street' && (
          <ul ref={list} className={`order-3 flex flex-col *:shrink-0 ${SCROLL}`}>
            {rows.slice(0, shown).map((t, i) => i === 0 ? (
              <li key={t.id} className={`${CARD} mb-3 flex flex-col p-[18px]`}>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-2xl font-bold tracking-[-0.04em]">{zoneName(t.zoneId)}</h2>
                  {isTest(t) && <span className="text-right text-sm font-semibold">Test spot, not in the count</span>}
                </div>
                <p className="text-sm text-quiet">{details(t)}</p>
                {labelling === t.id ? (
                  <div className="my-2 flex flex-col gap-2.5">
                    <LabelFields value={labelsOf(t)} onChange={(d) => setLabels((x) => ({ ...x, [t.id]: d }))} buildings={buildings} />
                    <button type="button" disabled={busyId === t.id} onClick={() => act(t, 'label')} className={`h-11 rounded-full border border-ink bg-card text-[15px] font-semibold disabled:opacity-40 ${FOCUS}`}>Save labels</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => { setChosen(t.id); setLabelling(t.id); }} className={`-mx-1 flex min-h-11 items-center gap-2 self-start rounded-lg px-1 text-left text-sm font-semibold ${FOCUS}`}>
                    {labelWords(t, buildings) || (SHOW_BUILDINGS ? 'Add number or building' : 'Add number')}{labelWords(t, buildings) && <span className="font-normal text-quiet underline underline-offset-4">Edit</span>}
                  </button>
                )}
                <p className="text-sm text-quiet">{t.stillThereAt ? `Still there ${formatAgo(t.stillThereAt, now)}` : 'Not looked at since'}</p>
                {t.id === chosen && ageMinutes(t.createdAt, now) < RULES.crewPhotoKeepMinutes && <BeforePhoto key={t.id} store={store} tagId={t.id} optional className="mt-3 h-[190px] rounded-[20px]" />}
                <AfterPhoto shot={after.shot?.tagId === t.id ? after.shot : null} onTake={(f) => { setChosen(t.id); after.take(t.id, f); }} wanted={!!t.buildingId} />
                <div className="mt-3.5 flex gap-2.5">
                  <button type="button" disabled={busyId === t.id} onClick={() => act(t, 'still')} className={NO}>Still there</button>
                  <button type="button" disabled={busyId === t.id} onClick={() => act(t, 'cleaned')} className={YES}>Cleaned up</button>
                </div>
                {errors[t.id] && <p role="alert" className="mt-2 text-sm">{errors[t.id]}</p>}
                {PHOTO_CHECK_SAMPLES && <CityNote key={t.id} store={store} tag={t} busy={busyId === t.id} onDraft={() => setFiling({ tag: t, start: 'details' })} onNumber={() => setFiling({ tag: t, start: 'file' })} onUndo={() => act(t, 'unfile')} />}
              </li>
            ) : (
              <li key={t.id} className="group overflow-hidden bg-card last:rounded-b-[28px] nth-2:rounded-t-[28px]">
                <button type="button" onClick={() => { setChosen(t.id); if (wide) list.current?.scrollTo({ top: 0 }); else mapBox.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }} className={`flex w-full items-center gap-3 pl-4 text-left ${FOCUS} focus-visible:-outline-offset-4`}>
                  <SpotIcon mark={spotMark({ status: 'open', size: t.size, steerClear: t.cleaning === 'hard', test: isTest(t) })} />
                  <span className="min-w-0 flex-1 border-t border-rule py-3 pr-[18px] group-nth-2:border-t-0">
                    <span className="block text-[17px] font-semibold leading-snug tracking-tight">{zoneName(t.zoneId)}</span>
                    {labelWords(t, buildings) && <span className="block text-sm font-semibold">{labelWords(t, buildings)}</span>}
                    <span className="block text-sm text-quiet">{details(t)}{isTest(t) && ' Test spot, not in the count.'}{t.cityRequest && <span className="font-semibold text-ink"> With 311.</span>}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {tab === 'street' && rows.length > shown && <button type="button" onClick={() => setShown((n) => n + PAGE)} className={`${NO} order-3 flex-none lg:mb-5`}>Show more</button>}
        </div>
      </div>
    </main>
  );
}
