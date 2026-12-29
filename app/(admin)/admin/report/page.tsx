'use client';
// More > Building report: one building over a month or a week, to read here or print. The figures come from store.getBuildingReport().
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { COMMON_ERRORS, errorText } from '@/components/admin/helpers';
import { LoadFailed } from '@/components/admin/LoadFailed';
import { PhotoPair } from '@/components/admin/PhotoPair';
import { formatDuration } from '@/components/resident/helpers';
import { BigTitle, BTN_PRIMARY, BTN_SECONDARY, CARD, ErrorNote, FOCUS, NAV_SPACE } from '@/components/resident/ui';
import { useStore } from '@/components/useStore';
import type { Building } from '@/lib/data/types';
import { isMonth, periodDays, photosKept, recentMonths, recentWeeks, type BuildingReport, type BuildingReportRow } from '@/lib/rules/buildingReport';
import { RULES } from '@/lib/rules/config';
import { liveReload } from '@/lib/ui/liveReload';
import { ratingWords } from '@/lib/ui/status';

const SELECT = `h-12 min-w-0 flex-1 basis-60 rounded-full border border-quiet bg-card px-4 text-base font-semibold ${FOCUS}`;
const zone = { timeZone: RULES.timeZone } as const;
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { ...zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** A bare date or month, already in New York days, so it is read and written as UTC. */
const plain = (day: string, how: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { ...how, timeZone: 'UTC' });
const WORDS = { month: { tab: 'Month', now: 'this month', end: 'month’s' }, week: { tab: 'Week', now: 'this week', end: 'week’s' } } as const;
type Kind = keyof typeof WORDS;
/** 'January 2027', or 'Jan 4 to 10, 2027' for a week. */
function periodName(period: string): string {
  if (isMonth(period)) return plain(`${period}-01`, { month: 'long', year: 'numeric' });
  const { from, to } = periodDays(period)!;
  const [a, b] = [from, to].map((d) => ({ day: plain(d, { day: 'numeric' }), month: plain(d, { month: 'short' }), year: d.slice(0, 4) }));
  if (a.year !== b.year) return `${a.month} ${a.day}, ${a.year} to ${b.month} ${b.day}, ${b.year}`;
  return `${a.month} ${a.day} to ${a.month === b.month ? '' : `${b.month} `}${b.day}, ${b.year}`;
}
/** A year back either way, newest first. */
const choices = (kind: Kind, now: string) => (kind === 'month' ? recentMonths(now, 12) : recentWeeks(now, 52));
/** Short enough for a large figure. */
const short = (minutes: number) => (minutes < 1 ? '<1 min' : formatDuration(minutes));
const spotName = (r: Pick<BuildingReportRow, 'spotNumber'>) => (r.spotNumber ? `Number ${r.spotNumber}` : 'No number');

const hasPhotos = (r: BuildingReportRow, now: string) => { const k = photosKept(r, now); return k.before || k.after; };

function outcome(r: BuildingReportRow): string {
  if (r.state === 'street') return 'Still on the street';
  if (r.state === 'not_cleanable') return 'Couldn’t be cleaned';
  return `Cleaned ${when(r.cleanedAt!)}, ${formatDuration(r.minutesToClean!)} after it was logged`;
}

export default function BuildingReportPage() {
  const store = useStore();
  const [buildings, setBuildings] = useState<Building[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('month');
  const [period, setPeriod] = useState<string | null>(null); // null is the one under way
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<BuildingReport | null>(null);
  const [now, setNow] = useState('');
  const [photos, setPhotos] = useState(false); // a month of photos is a lot to load, so only when asked for
  const [error, setError] = useState<string | null>(null);

  const turn = useRef(0); // only the last one asked for may show, however late an earlier answer comes
  const load = useCallback(async () => {
    if (!store) return;
    const mine = ++turn.current;
    setLoading(true);
    try {
      const at = new Date().toISOString();
      const list = await store.listBuildings();
      const id = picked && list.some((b) => b.id === picked) ? picked : list[0]?.id;
      const r = id ? await store.getBuildingReport(id, period ?? choices(kind, at)[0]) : null;
      if (mine !== turn.current) return;
      setNow(at); setBuildings(list); setReport(r); setError(null);
    } catch (e) {
      if (mine !== turn.current) return;
      setReport(null); setError(errorText(e, COMMON_ERRORS, 'Couldn’t load the report. Check your signal, then try again.'));
    }
    setLoading(false);
  }, [store, picked, kind, period]);

  useEffect(() => {
    if (!store) return;
    return liveReload(store, ['tags'], load);
  }, [store, load]);

  if (error && !buildings) return <main className="mx-auto w-full max-w-md px-5 py-6"><LoadFailed onRetry={load} /></main>;

  const withPhotos = report?.rows.filter((r) => hasPhotos(r, now)).length ?? 0;
  const words = WORDS[report && !isMonth(report.period) ? 'week' : 'month'];
  const periods = now ? choices(kind, now) : [];
  const underWay = !!report && report.period === (isMonth(report.period) ? recentMonths(now, 1) : recentWeeks(now, 1))[0];
  const quiet = !!report && report.rows.length === 0;
  function print() {
    if (!report) return;
    const title = document.title;
    document.title = `${report.building.name}, ${periodName(report.period)}`; // the name a saved PDF gets
    window.addEventListener('afterprint', () => { document.title = title; }, { once: true });
    window.print();
  }
  const figures: [string, string][] = report ? [
    [String(report.logged), 'spots logged'],
    [String(report.cleaned), 'cleaned up'],
    [String(report.stillThere), underWay ? 'still there now' : `still there at ${words.end} end`],
    [report.medianMinutesToClean === null ? '–' : short(report.medianMinutesToClean), 'typical time to clean'],
  ] : [];

  return (
    <main className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-5 pt-4 lg:max-w-3xl ${NAV_SPACE} lg:pb-10 print:max-w-none print:p-0`}>
      <div className="print:hidden"><BigTitle second="By month or week">Building report</BigTitle></div>
      {!buildings && <p role="status" className="py-6 text-quiet">Loading…</p>}
      {buildings?.length === 0 && (
        <div className={`${CARD} flex flex-col gap-3 p-5`}>
          <p className="text-[17px] font-semibold tracking-tight">No buildings yet.</p>
          <p className="text-sm text-quiet">Add one, then label its spots in Spots.</p>
          <Link href="/admin/settings#buildings" className={`${BTN_PRIMARY} ${FOCUS}`}>Add a building</Link>
        </div>
      )}
      {!!buildings?.length && (
          <div className="flex flex-wrap gap-2.5 print:hidden">
            <div role="group" aria-label="Month or week" className="grid w-full grid-cols-2 rounded-full bg-[#E6E6EA] p-1">
              {(['month', 'week'] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setPeriod(null); }} className={`h-11 rounded-full text-base font-semibold ${FOCUS} ${kind === k ? 'bg-ink text-card' : ''}`}>{WORDS[k].tab}</button>)}
            </div>
            <select aria-label="Building" value={picked ?? buildings[0].id} onChange={(e) => setPicked(e.target.value)} className={SELECT}>{buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
            <select aria-label={WORDS[kind].tab} value={period ?? periods[0]} onChange={(e) => setPeriod(e.target.value)} className={SELECT}>{periods.map((p) => <option key={p} value={p}>{periodName(p)}</option>)}</select>
          </div>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {error && <button type="button" disabled={loading} onClick={load} className={`${BTN_SECONDARY} ${FOCUS}`}>{loading ? 'Trying…' : 'Try again'}</button>}
      {report && (
        <div aria-busy={loading} className="flex flex-col gap-3.5">

          <header className="flex items-start justify-between gap-4 pt-2">
            <div>
              <h2 className="text-[28px] font-bold leading-tight tracking-[-0.04em]">{report.building.name}</h2>
              <p role="status" className="text-quiet">{periodName(report.period)}{underWay && `, so far (${when(now)})`}</p>
            </div>
            <div className="hidden print:block"><span role="img" aria-label="WSTED" className="wsted-mark h-[46px] w-[48px]" style={{ printColorAdjust: 'exact' }} /></div>
          </header>

          {!quiet && <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
            {figures.map(([n, label]) => (
              <div key={label} className={`${CARD} flex flex-col-reverse justify-end px-[18px] pb-4 pt-3 print:border print:border-rule print:shadow-none`}>
                <dt className="text-sm font-semibold leading-snug text-quiet">{label}</dt>
                <dd className="text-[34px] font-bold leading-tight tracking-[-0.045em] tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>}
          {!quiet && <div className="text-sm">
            {report.alreadyThere > 0 && <p><span className="font-semibold">Already there when the {words.tab.toLowerCase()} began: </span>{report.alreadyThere}</p>}
            <p><span className="font-semibold">Cleanup days: </span>{report.cleanupDays.length ? report.cleanupDays.map((d) => plain(d, { month: 'short', day: 'numeric' })).join(', ') : 'none yet'}</p>
            {report.cleaned > 0 && <p><span className="font-semibold">After photos: </span>taken for {report.withAfterPhoto} of {report.cleaned} cleaned {report.cleaned === 1 ? 'spot' : 'spots'}</p>}
            {report.notCleanable > 0 && <p><span className="font-semibold">Couldn’t be cleaned: </span>{report.notCleanable}</p>}
          </div>}

          {withPhotos > 0 && <button type="button" aria-pressed={photos} onClick={() => setPhotos(!photos)} className={`${BTN_SECONDARY} ${FOCUS} print:hidden`}>{photos ? 'Leave photos out' : `Add photos (${withPhotos} ${withPhotos === 1 ? 'spot' : 'spots'})`}</button>}

          {quiet ? (
            <div className={`${CARD} flex flex-col gap-1.5 p-5`}>
              <p className="text-[17px] font-semibold tracking-tight">{underWay ? `No spots here ${words.now} so far.` : `No spots here in ${isMonth(report.period) ? periodName(report.period) : 'that week'}.`}</p>
              <p className="text-sm text-quiet">Nothing was logged, and nothing was left from before. A spot counts once it has this building’s label in Spots.</p>
            </div>
          ) : (
            <ul aria-label="Spots" className={`${CARD} flex flex-col divide-y divide-rule overflow-hidden print:rounded-none print:shadow-none`}>
              {report.rows.map((r) => (
                <li key={r.tagId} className="flex break-inside-avoid flex-col gap-2.5 px-[18px] py-3.5 print:px-0">
                  <div>
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-[17px] font-semibold tracking-tight">{spotName(r)}</h3>
                      <span className="text-right text-sm text-quiet">{ratingWords(r)}</span>
                    </div>
                    <p className="text-sm text-quiet">Logged {when(r.loggedAt)}</p>
                    <p className="text-sm">{outcome(r)}{r.state === 'cleaned' && (!r.afterPhoto ? '. No after photo.' : photosKept(r, now).after ? '. After photo taken.' : '. After photo taken, since deleted.')}</p>
                  </div>
                  {store && photos && hasPhotos(r, now) && <PhotoPair store={store} tagId={r.tagId} name={spotName(r)} row={r} />}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-quiet">Photos our crew took are kept for {RULES.crewPhotoKeepMinutes / 1440} days, and any others for a day. The dates and numbers stay. Times are New York times. Tests and rejected reports are left out.</p>
          <button type="button" disabled={loading} onClick={print} className={`${BTN_PRIMARY} ${FOCUS} print:hidden`}>Print or save as PDF</button>
        </div>
      )}
    </main>
  );
}
