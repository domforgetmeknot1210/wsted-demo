'use client';
// One job sheet, as the cleaning company sees it and as an admin checks it first. It shows only what store.getJobSheet() gives.
import { useEffect, useState } from 'react';
import { formatDuration } from '@/components/resident/helpers';
import { BTN_PRIMARY, CARD, FOCUS } from '@/components/resident/ui';
import type { JobSheet, JobSheetPhoto, JobSheetSpot } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { ratingWords } from '@/lib/ui/status';
import { JobMap } from './JobMap';

const plain = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const dayWords = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: RULES.timeZone });
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: RULES.timeZone });

function Picture({ photo, word, name }: { photo?: JobSheetPhoto; word: string; name: string }) {
  const [made, setMade] = useState<string | null>(null);
  const blob = photo?.blob;
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    const t = setTimeout(() => setMade(u), 0);
    return () => { clearTimeout(t); URL.revokeObjectURL(u); };
  }, [blob]);
  const src = photo?.url ?? made;
  if (!photo || !src) return null;
  return (
    <figure className="flex min-w-0 flex-1 flex-col gap-1">
      {/* eslint-disable-next-line @next/next/no-img-element -- a private link that lasts minutes, or a blob: URL */}
      <img src={src} alt={`${name}, ${word.toLowerCase()}`} className="aspect-[4/3] w-full rounded-2xl bg-rule object-cover" />
      <figcaption className="text-xs font-semibold">{word}</figcaption>
    </figure>
  );
}

function Spot({ s }: { s: JobSheetSpot }) {
  const name = s.spotNumber ? `Number ${s.spotNumber}` : 'No number';
  return (
    <li className="flex break-inside-avoid flex-col gap-2.5 px-[18px] py-3.5 print:px-0">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <h4 className="text-[17px] font-semibold tracking-tight">{name}</h4>
          <span className="text-right text-sm text-quiet">{ratingWords(s)}</span>
        </div>
        <p className="text-sm text-quiet">Logged {when(s.loggedAt)}</p>
        <p className="text-sm">{s.state === 'cleaned' ? `Cleaned ${when(s.cleanedAt!)}` : s.state === 'street' ? 'Still on the street' : 'Couldn’t be cleaned'}</p>
      </div>
      {(s.before || s.after) && <div className="flex gap-2.5 print:max-w-md"><Picture photo={s.before} word="Before" name={name} /><Picture photo={s.after} word="After" name={name} /></div>}
    </li>
  );
}

export function JobSheetView({ sheet }: { sheet: JobSheet }) {
  const figures: [string, string][] = [
    [sheet.perWeek === null ? '–' : String(sheet.perWeek), 'spots in a typical week'],
    [String(sheet.spots.length), `${sheet.spots.length === 1 ? 'spot' : 'spots'} since ${plain(sheet.from)}`],
    sheet.visits ? [String(sheet.visits), sheet.visits === 1 ? 'visit by our crew' : 'visits by our crew'] : [String(sheet.cleaningDays), sheet.cleaningDays === 1 ? 'day we cleaned' : 'days we cleaned'],
    [sheet.minutesPerVisit ? formatDuration(sheet.minutesPerVisit) : '–', sheet.timed ? 'on site each visit, on average' : 'on site each visit'],
  ];
  const most = Math.max(1, ...sheet.byWeek.map((w) => w.logged));
  const photos = sheet.spots.some((s) => s.before || s.after);
  return (
    <article aria-label={`Job sheet for ${sheet.building}`} className="flex flex-col gap-3.5">
      <header className="pt-2">
        <h2 className="text-[34px] font-bold leading-tight tracking-[-0.045em] break-words">{sheet.building}</h2>
        {sheet.where && <p className="text-[17px]">{sheet.where}</p>}
        <p className="text-quiet">Dog waste cleaning. Prepared for {sheet.company}.</p>
      </header>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
        {figures.map(([n, label]) => (
          <div key={label} className={`${CARD} flex flex-col-reverse justify-end px-[18px] pb-4 pt-3 print:border print:border-rule print:shadow-none`}>
            <dt className="text-sm font-semibold leading-snug text-quiet">{label}</dt>
            <dd className="text-[34px] font-bold leading-tight tracking-[-0.045em] tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      {sheet.access && (
        <section className={`${CARD} flex flex-col gap-1 p-[18px] print:border print:border-rule print:shadow-none`}>
          <h3 className="text-[17px] font-semibold tracking-tight">Getting in</h3>
          <p className="break-words">{sheet.access}</p>
        </section>
      )}
      {sheet.spots.length === 0 ? (
        <p className={`${CARD} p-[18px]`}>No spots have been logged here since {plain(sheet.from)}.</p>
      ) : (
        <>
          <JobMap spots={sheet.spots} className="h-72 overflow-hidden rounded-[28px] lg:h-96 print:h-72" />
          <p className="text-sm text-quiet">Black marks are still on the street or couldn’t be cleaned. White marks are cleaned.</p>
          <section className={`${CARD} break-inside-avoid p-[18px] print:border print:border-rule print:shadow-none`}>
            <h3 className="pb-2 text-[17px] font-semibold tracking-tight">Week by week</h3>
            <table className="w-full text-sm tabular-nums">
              <thead><tr className="text-left text-quiet"><th className="py-1 font-semibold">Week of</th><th className="w-1/2 font-semibold">Logged</th><th className="text-right font-semibold">Cleaned</th></tr></thead>
              <tbody>
                {sheet.byWeek.map((w, i) => (
                  <tr key={w.monday} className="border-t border-rule">
                    <th scope="row" className="py-2 text-left font-normal">{plain(w.monday)}{i === sheet.byWeek.length - 1 && ', so far'}</th>
                    <td><span className="flex items-center gap-2"><span className="w-6 font-semibold">{w.logged}</span><span aria-hidden="true" className="h-2.5 flex-1"><span className="block h-full rounded-full bg-ink" style={{ width: `${(w.logged / most) * 100}%`, printColorAdjust: 'exact' }} /></span></span></td>
                    <td className="text-right font-semibold">{w.cleaned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <h3 className="pt-1 text-2xl font-bold tracking-[-0.04em]">Spots</h3>
          <ul aria-label="Spots" className={`${CARD} flex flex-col divide-y divide-rule overflow-hidden print:rounded-none print:shadow-none`}>
            {sheet.spots.map((s, i) => <Spot key={`${s.loggedAt}:${i}`} s={s} />)}
          </ul>
        </>
      )}
      <p className="text-xs text-quiet">
        The building agreed that WSTED may share this page with {sheet.company}. Please don’t pass it on.
        {photos && ` Photos are our crew’s own, from the newest spots.`} Times are New York times.
      </p>
      <button type="button" onClick={() => window.print()} className={`${BTN_PRIMARY} ${FOCUS} print:hidden`}>Print or save as PDF</button>
    </article>
  );
}
