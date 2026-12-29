'use client';
// A3 heat maps, A4 metrics per zone, A8 export. Cells and metrics come from store.heatmapReport(); nothing is computed here.
import { useCallback, useEffect, useState } from 'react';
import { cellToLatLng } from 'h3-js';
import { COMMON_ERRORS, csvFilename, csvFilenameRange, errorText, fmtMin, HEAT_COLOR, heatRange, pct, periodFor, periodFromDates, PERIODS, type PeriodKey } from '@/components/admin/helpers';
import { BigTitle, CARD, FOCUS, NAV_SPACE } from '@/components/resident/ui';
import { lazyMap } from '@/components/lazyMap';
import { useStore } from '@/components/useStore';
import type { HeatCell, HeatmapLayer } from '@/lib/data/DataStore';
import type { Zone } from '@/lib/data/types';
import type { Metrics } from '@/lib/rules/metrics';
import { reportZone } from '@/lib/rules/geo';
import { RULES } from '@/lib/rules/config';
import { zoneBelowTarget } from '@/lib/rules/sla';
import { SHOW_CREW } from '@/lib/ui/features';
import { liveReload } from '@/lib/ui/liveReload';

const HeatMap = lazyMap(() => import('@/components/admin/HeatMap').then((m) => m.HeatMap));

const LAYERS: { key: HeatmapLayer; label: string; more: string; fmt: (v: number) => string }[] = [
  { key: 'volume', label: 'Report volume', more: 'More reports', fmt: (v) => String(Math.round(v)) },
  { key: 'cleanups', label: 'Cleanup frequency', more: 'More cleanups', fmt: (v) => String(Math.round(v)) },
  { key: 'median_minutes', label: 'Median time to clean', more: 'Slower', fmt: fmtMin },
];

interface ZoneRow { zone: Zone; m: Metrics }

const seg = (on: boolean) => `h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-semibold ${FOCUS} ${on ? 'bg-ink text-card' : 'bg-[#E6E6EA] text-ink'}`;

export default function HeatmapsPage() {
  const store = useStore();
  const [periodKey, setPeriodKey] = useState<PeriodKey>('week');
  const [layer, setLayer] = useState<HeatmapLayer>('volume');
  const [cells, setCells] = useState<HeatCell[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [rows, setRows] = useState<ZoneRow[]>([]);
  const [overall, setOverall] = useState<Metrics | null>(null);
  const [picked, setPicked] = useState<HeatCell | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportFrom, setExportFrom] = useState('');
  const [exportTo, setExportTo] = useState('');

  const load = useCallback(async () => {
    if (!store) return;
    const period = periodFor(periodKey, new Date().toISOString());
    try {
      const r = await store.heatmapReport(layer, period);
      setZones(r.byZone.map((x) => x.zone)); setCells(r.cells); setOverall(r.overall); setRows(r.byZone); setPicked(null); setError(null);
    } catch (e) {
      setError(errorText(e, COMMON_ERRORS, 'Could not load the heat map. Try again.'));
    }
  }, [store, periodKey, layer]);

  useEffect(() => {
    if (!store) return;
    return liveReload(store, ['tags', 'zones'], load, 10_000);
  }, [store, load]);

  const RANGE_ERRORS = { missing: 'Pick both dates, or clear them to use the period above.', order: 'The end date is before the start date.', future: 'The start date is in the future.' } as const;

  async function exportCsv() {
    if (!store) return;
    const now = new Date().toISOString();
    const custom = exportFrom !== '' || exportTo !== '';
    let range = periodFor(periodKey, now);
    let filename = csvFilename(periodKey, now);
    if (custom) {
      const r = periodFromDates(exportFrom, exportTo, now);
      if ('error' in r) { setError(RANGE_ERRORS[r.error]); return; }
      range = r.period;
      filename = csvFilenameRange(exportFrom, exportTo);
    }
    setExporting(true);
    try {
      const csv = await store.exportCsv(range);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setError(null);
    } catch (e) {
      setError(errorText(e, COMMON_ERRORS, 'Export failed. Try again.'));
    }
    setExporting(false);
  }

  const L = LAYERS.find((l) => l.key === layer)!;
  const { min, max } = heatRange(cells.map((c) => c.value));
  const period = PERIODS.find((p) => p.key === periodKey)!;
  const days = period.days;
  const zoneName = (c: HeatCell) => {
    const [lat, lng] = cellToLatLng(c.h3);
    return reportZone({ lat, lng }, zones)?.name ?? 'Outside zones';
  };
  const split = overall ? overall.cleanedByContractors + overall.cleanedByVolunteers : 0;

  return (
    <main className={`mx-auto flex w-full max-w-md lg:max-w-[1440px] flex-1 flex-col gap-3.5 px-5 pt-4 lg:px-11 ${NAV_SPACE} lg:pb-10`}>
      <BigTitle second="By area">Heat maps</BigTitle>
      <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
        {PERIODS.map((p) => <button key={p.key} aria-pressed={p.key === periodKey} onClick={() => setPeriodKey(p.key)} className={seg(p.key === periodKey)}>{p.label}</button>)}
      </div>
      <div role="group" aria-label="Layer" className="flex flex-wrap gap-2">
        {LAYERS.map((l) => <button key={l.key} aria-pressed={l.key === layer} onClick={() => setLayer(l.key)} className={seg(l.key === layer)}>{l.label}</button>)}
      </div>
      {error && <p role="alert" className="rounded-2xl border border-ink bg-card px-4 py-3 text-sm">{error}</p>}

      <div className="flex flex-wrap items-stretch gap-3.5">
        <section className="relative h-[60vh] min-h-[420px] min-w-0 flex-[999_1_560px] overflow-hidden rounded-[28px] bg-rule" aria-label={`${L.label} heat map`}>
          <HeatMap cells={cells} zones={zones} label={`Hex heat map of ${L.label.toLowerCase()}, last ${period.label.toLowerCase()}`} onPick={setPicked} className="absolute inset-0 [&_.maplibregl-ctrl-bottom-right]:mb-[5.5rem] lg:[&_.maplibregl-ctrl-bottom-right]:mb-16" />
          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center gap-x-3 gap-y-1 frost rounded-[20px] px-4 py-2.5 text-sm">
            <span>Fewer</span>
            <span className="h-2.5 w-28 rounded-full" style={{ background: `linear-gradient(90deg, ${HEAT_COLOR}1F, ${HEAT_COLOR}CC)` }} aria-hidden />
            <span>{L.more}</span>
            <span className="font-semibold">{cells.length ? `${L.fmt(min)} to ${L.fmt(max)} per cell` : 'No cells in this period'}</span>
            {picked && <span className="font-semibold">Selected cell: {L.fmt(picked.value)} · {zoneName(picked)}</span>}
          </div>
        </section>

        <aside className={`${CARD} flex min-w-0 flex-1 basis-80 flex-col gap-4 p-5 lg:basis-96`} aria-label="Metrics">
          <h2 className="text-[17px] font-bold tracking-tight">By zone · last {period.label.toLowerCase()}</h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-quiet">
                  <th scope="col" className="border-b border-rule py-2 pr-2 text-left font-normal">Zone</th>
                  <th scope="col" className="border-b border-rule p-2 text-left font-normal">Reports</th>
                  <th scope="col" className="border-b border-rule p-2 text-left font-normal">Median</th>
                  <th scope="col" className="border-b border-rule p-2 text-left font-normal">Cleaned on time</th>
                  {SHOW_CREW && <th scope="col" className="border-b border-rule p-2 text-left font-normal">Volunteer</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ zone, m }) => {
                  const missed = zoneBelowTarget(m);
                  return (
                    <tr key={zone.id}>
                      <th scope="row" className="border-b border-rule py-2 pr-2 text-left font-semibold">
                        {zone.name}
                        {missed && <span className="block text-xs font-semibold"><span aria-hidden="true">▼ </span>Below {Math.round(RULES.onTimeTarget * 100)}% on time</span>}
                        {m.overdueNow > 0 && <span className="block text-xs font-semibold"><span aria-hidden="true">! </span>{m.overdueNow} overdue now</span>}
                      </th>
                      <td className="border-b border-rule p-2 tabular-nums">{m.reports}</td>
                      <td className={`border-b border-rule p-2 tabular-nums`}>{fmtMin(m.medianMinutesToClean)}</td>
                      <td className={`border-b border-rule p-2 tabular-nums ${missed ? 'font-bold underline' : ''}`}>{pct(m.slaMet)}</td>
                      {SHOW_CREW && <td className="border-b border-rule p-2 tabular-nums">{pct(m.volunteerShare)}</td>}
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={SHOW_CREW ? 5 : 4} className="p-3 text-quiet">No zones yet.</td></tr>}
              </tbody>
            </table>
          </div>

          <h2 className="text-[17px] font-bold tracking-tight">Repeat hot spots · {RULES.repeatHotspotDays}+ days of {days}</h2>
          {overall && overall.repeatHotspots.length > 0 ? (
            <ul className="flex flex-col gap-2 text-sm">
              {overall.repeatHotspots.map((h) => {
                const [lat, lng] = cellToLatLng(h.h3);
                return (
                  <li key={h.h3} className="flex flex-wrap justify-between gap-2">
                    <span>{reportZone({ lat, lng }, zones)?.name ?? 'Outside zones'} · <span className="text-xs">{lat.toFixed(4)}, {lng.toFixed(4)}</span></span>
                    <span className="text-quiet">{Math.min(h.days, days)} of {days} days</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-quiet">None in this period{days < RULES.repeatHotspotDays ? `. Pick Week or 2 weeks: a spot needs ${RULES.repeatHotspotDays} days to count.` : '.'}</p>
          )}

          <h2 className="text-[17px] font-bold tracking-tight">Cleaned by</h2>
          {overall && split > 0 ? (
            <div className="flex flex-col gap-2">
              <div className="flex h-3 overflow-hidden rounded-full border border-rule" role="img" aria-label={`${overall.cleanedByContractors} by contractors, ${overall.cleanedByVolunteers} by volunteers`}>
                <span className="bg-ink" style={{ width: `${(overall.cleanedByContractors / split) * 100}%` }} />
                <span className="bg-cleaned" style={{ width: `${(overall.cleanedByVolunteers / split) * 100}%` }} />
              </div>
              <dl className="flex flex-wrap justify-between gap-2 text-sm">
                <div><dt className="text-quiet">Contractors</dt><dd className="font-semibold tabular-nums">{overall.cleanedByContractors} · {pct(overall.cleanedByContractors / split)}</dd></div>
                <div><dt className="text-quiet">Volunteers</dt><dd className="font-semibold tabular-nums">{overall.cleanedByVolunteers} · {pct(overall.volunteerShare)}</dd></div>
              </dl>
            </div>
          ) : (
            <p className="text-sm text-quiet">No cleanups in this period.</p>
          )}

          {overall && (
            <dl className="grid grid-cols-2 gap-3 border-t border-rule pt-3 text-sm">
              <div><dt className="text-quiet">Reports</dt><dd className="font-semibold tabular-nums">{overall.reports}</dd></div>
              <div><dt className="text-quiet">Cleaned</dt><dd className="font-semibold tabular-nums">{overall.cleaned}</dd></div>
              <div><dt className="text-quiet">Median to clean</dt><dd className="font-semibold tabular-nums">{fmtMin(overall.medianMinutesToClean)}</dd></div>
              <div><dt className="text-quiet">Not cleanable</dt><dd className="font-semibold tabular-nums">{pct(overall.notCleanableRate)}</dd></div>
            </dl>
          )}
          <p className="mt-auto text-[13px] leading-snug text-quiet">Real reports only. Tests and sample data are left out.</p>
        </aside>
      </div>
      <div className={`${CARD} flex flex-wrap items-end gap-3 p-5`} role="group" aria-label="Export CSV">
        <div className="flex min-w-0 flex-1 basis-32 flex-col gap-1"><label htmlFor="exp-from" className="text-sm font-semibold">Export from</label><input id="exp-from" type="date" value={exportFrom} onChange={(e) => setExportFrom(e.target.value)} className="h-12 w-full min-w-0 rounded-2xl border border-quiet bg-card px-3 text-sm" /></div>
        <div className="flex min-w-0 flex-1 basis-32 flex-col gap-1"><label htmlFor="exp-to" className="text-sm font-semibold">To</label><input id="exp-to" type="date" value={exportTo} onChange={(e) => setExportTo(e.target.value)} className="h-12 w-full min-w-0 rounded-2xl border border-quiet bg-card px-3 text-sm" /></div>
        <button onClick={exportCsv} disabled={!store || exporting} className={`h-12 w-full rounded-full bg-ink px-6 font-semibold text-card disabled:opacity-40 lg:w-auto ${FOCUS}`}>
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
        <p className="w-full text-xs text-quiet">Both days are included. Leave the dates empty to export the period above ({PERIODS.find((p) => p.key === periodKey)?.label.toLowerCase()}).</p>
      </div>
    </main>
  );
}
