'use client';
// A7: add, move, take out of service and back; bag counts and service history from the drop-off logs. A2: mark a drop-off full so it joins the crew queue.
import { Fragment, useCallback, useEffect, useState } from 'react';
import { useStore } from '@/components/useStore';
import { ageMinutes, COMMON_ERRORS, dropoffSummary, errorText, fmtMin, periodFor, PERIODS, type PeriodKey } from '@/components/admin/helpers';
import type { Dropoff, DropoffLog, DropoffLogKind, DropoffStatus, Profile, Zone } from '@/lib/data/types';
import { zoneFor } from '@/lib/rules/geo';
import { DROPOFF_STATUS_WORDS } from '@/lib/ui/status';

const GLYPH: Record<DropoffStatus, string> = { available: '□', full: '■', out_of_service: '☒' };
const LOG_WORDS: Record<DropoffLogKind, string> = { drop: 'Bags dropped off', full_report: 'Reported full', serviced: 'Serviced' };
const ERRORS: Record<string, string> = { ...COMMON_ERRORS, bad_transition: 'That change is not allowed from its current status.' };
const seg = (on: boolean) => `h-11 rounded-lg border px-4 text-sm ${on ? 'border-ink bg-ink font-semibold text-ground' : 'border-rule bg-card text-ink'}`;

interface Form { id: string | null; name: string; lat: string; lng: string }
const BLANK: Form = { id: null, name: '', lat: '', lng: '' };
function History({ logs }: { logs: DropoffLog[] }) {
  const sum = dropoffSummary(logs);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="label">{sum.drops} drops · {sum.bags} bags · {sum.fullReports} full reports · {sum.services} services</p>
      {logs.length ? (
        <ul className="max-h-48 divide-y divide-rule overflow-y-auto">
          {logs.map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-2 py-1.5">
              <span>{LOG_WORDS[l.kind]}{l.kind !== 'full_report' ? ` · ${l.bags} ${l.bags === 1 ? 'bag' : 'bags'}` : ''}</span>
              <span className="font-mono text-xs">{new Date(l.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-quiet">No activity in this period.</p>}
    </div>
  );
}

const input = 'h-11 w-full rounded-lg border border-rule bg-ground px-3';

export default function DropoffsPage() {
  const store = useStore();
  const [dropoffs, setDropoffs] = useState<Dropoff[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [crew, setCrew] = useState<Profile[]>([]);
  const [logs, setLogs] = useState<Map<string, DropoffLog[]>>(new Map());
  const [periodKey, setPeriodKey] = useState<PeriodKey>('week');
  const [openId, setOpenId] = useState<string | null>(null);
  const [now, setNow] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState<Form>(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const t = new Date().toISOString();
      const period = periodFor(periodKey, t);
      const [d, z, c] = await Promise.all([store.listDropoffs(), store.listZones(), store.listProfiles('contractor')]);
      const perDropoff = await Promise.all(d.map(async (x) => [x.id, await store.listDropoffLogs({ dropoffId: x.id, period })] as const));
      setNow(t); setDropoffs(d); setZones(z); setCrew(c); setLogs(new Map(perDropoff));
    } catch (err) { setError(errorText(err, ERRORS, 'Could not load drop-offs. Try again.')); }
    setLoaded(true);
  }, [store, periodKey]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('dropoffs', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  const zoneName = (id: string) => zones.find((z) => z.id === id)?.name ?? id;
  const lat = Number(form.lat);
  const lng = Number(form.lng);
  const coordsOk = form.lat.trim() !== '' && form.lng.trim() !== '' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const zone = coordsOk ? zoneFor({ lat, lng }, zones) : undefined;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!store) return;
    setError(null); setNote(null);
    if (!form.name.trim()) return setError('Give the drop-off a name.');
    if (!coordsOk) return setError('Enter latitude and longitude as numbers.');
    if (!zone) return setError('That point is outside every zone. Drop-offs must sit inside one.');
    setBusy(true);
    try {
      const saved = await store.upsertDropoff({ id: form.id ?? `dropoff-${Date.now().toString(36)}`, name: form.name.trim(), point: { lat, lng }, zoneId: zone.id });
      setNote(`${form.id ? 'Moved' : 'Added'} ${saved.name} in ${zone.name}.`);
      setForm(BLANK);
      await load();
    } catch (err) { setError(errorText(err, ERRORS, 'Could not save. Try again.')); }
    setBusy(false);
  }

  async function setStatus(d: Dropoff, status: DropoffStatus) {
    if (!store) return;
    setError(null); setNote(null);
    try {
      await store.setDropoffStatus(d.id, status);
      setNote(`${d.name} is now ${DROPOFF_STATUS_WORDS[status].toLowerCase()}.${status === 'full' ? ' It is in the queue of contractors on shift in its zone.' : ''}`);
      await load();
    } catch (err) { setError(`${d.name}: ${errorText(err, ERRORS, 'could not change status.')}`); }
  }

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-3xl font-bold">Drop-offs</h1>
        <span className="label">{dropoffs.length} drop-offs · demo data</span>
      </div>
      <div role="group" aria-label="Period" className="flex flex-wrap gap-1.5">
        {PERIODS.map((p) => <button key={p.key} aria-pressed={p.key === periodKey} onClick={() => setPeriodKey(p.key)} className={seg(p.key === periodKey)}>{p.label}</button>)}
      </div>
      {error && <p role="alert" className="rounded-xl border border-ink bg-card p-3 text-sm">{error}</p>}
      {note && <p role="status" className="rounded-xl border border-rule bg-card p-3 text-sm">{note}</p>}

      <div className="flex flex-wrap items-start gap-5">
        <section className="min-w-0 flex-[999_1_560px] rounded-xl border border-rule bg-card p-5" aria-label="Drop-off list">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="label">
                  <th scope="col" className="border-b border-rule py-2 pr-2 text-left font-normal">Drop-off</th>
                  <th scope="col" className="border-b border-rule p-2 text-left font-normal">Zone</th>
                  <th scope="col" className="border-b border-rule p-2 text-left font-normal">Status</th>
                  <th scope="col" className="border-b border-rule p-2 text-left font-normal">Last serviced</th>
                  <th scope="col" className="border-b border-rule p-2 text-left font-normal">Bags · {PERIODS.find((p) => p.key === periodKey)?.label.toLowerCase()}</th>
                  <th scope="col" className="border-b border-rule p-2 text-left font-normal">Actions</th>
                </tr>
              </thead>
              <tbody>
                {dropoffs.map((d) => (
                  <Fragment key={d.id}>
                  <tr>
                    <th scope="row" className="border-b border-rule py-2 pr-2 text-left font-semibold">
                      {d.name}
                      <span className="label mt-0.5 block normal-case">{d.point.lat.toFixed(4)}, {d.point.lng.toFixed(4)}</span>
                    </th>
                    <td className="border-b border-rule p-2">{zoneName(d.zoneId)}</td>
                    <td className="border-b border-rule p-2"><span aria-hidden>{GLYPH[d.status]}</span> {DROPOFF_STATUS_WORDS[d.status]}</td>
                    <td className="border-b border-rule p-2 font-mono text-xs">{d.lastServicedAt ? `${fmtMin(ageMinutes(d.lastServicedAt, now))} ago` : 'Never'}</td>
                    <td className="border-b border-rule p-2 font-mono text-xs">{dropoffSummary(logs.get(d.id) ?? []).bags} bags · {dropoffSummary(logs.get(d.id) ?? []).fullReports} full</td>
                    <td className="border-b border-rule p-2">
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => setOpenId(openId === d.id ? null : d.id)} aria-expanded={openId === d.id} className="h-11 rounded-lg border border-rule px-3">History</button>
                        {d.status === 'available' && <button onClick={() => setStatus(d, 'full')} className="h-11 rounded-lg border border-ink px-3 font-semibold">Mark full</button>}
                        <button onClick={() => { setForm({ id: d.id, name: d.name, lat: String(d.point.lat), lng: String(d.point.lng) }); setError(null); setNote(null); }} className="h-11 rounded-lg border border-rule px-3">Edit or move</button>
                        {d.status === 'out_of_service'
                          ? <button onClick={() => setStatus(d, 'available')} className="h-11 rounded-lg border border-ink px-3 font-semibold">Back in service</button>
                          : <button onClick={() => setStatus(d, 'out_of_service')} className="h-11 rounded-lg border border-ink px-3 font-semibold">Take out of service</button>}
                      </div>
                    </td>
                  </tr>
                  {openId === d.id && (
                    <tr>
                      <td colSpan={6} className="border-b border-rule bg-ground p-3">
                        <History logs={logs.get(d.id) ?? []} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))}
                {loaded && !dropoffs.length && <tr><td colSpan={6} className="p-3 text-quiet">No drop-offs yet. Press Reset demo, or add one.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-[13px] leading-snug text-quiet">{crew.filter((c) => c.onShift).length} contractors on shift. A full drop-off joins the queue of contractors on shift in its zone; the app has no way yet to assign a drop-off to one named contractor. Bag counts come from resident drop logs. Demo data.</p>
        </section>

        <form onSubmit={save} className="flex min-w-0 flex-1 basis-80 flex-col gap-3 rounded-xl border border-rule bg-card p-5" aria-label={form.id ? 'Move drop-off' : 'Add drop-off'}>
          <span className="label">{form.id ? 'Edit or move' : 'Add a drop-off'}</span>
          <div className="flex flex-col gap-1"><label htmlFor="do-name" className="text-sm font-semibold">Name</label><input id="do-name" className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="flex flex-wrap gap-3">
            <div className="flex min-w-32 flex-1 flex-col gap-1"><label htmlFor="do-lat" className="text-sm font-semibold">Latitude</label><input id="do-lat" inputMode="decimal" className={`${input} font-mono`} value={form.lat} onChange={(e) => setForm({ ...form, lat: e.target.value })} /></div>
            <div className="flex min-w-32 flex-1 flex-col gap-1"><label htmlFor="do-lng" className="text-sm font-semibold">Longitude</label><input id="do-lng" inputMode="decimal" className={`${input} font-mono`} value={form.lng} onChange={(e) => setForm({ ...form, lng: e.target.value })} /></div>
          </div>
          <p className="text-sm text-quiet" aria-live="polite">{coordsOk ? (zone ? `Zone: ${zone.name}` : 'Outside every zone') : 'Zone is set from the point.'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !store} className="h-11 rounded-lg border-2 border-action-edge bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-40">{form.id ? 'Save move' : 'Add drop-off'}</button>
            {form.id && <button type="button" onClick={() => { setForm(BLANK); setError(null); }} className="h-11 rounded-lg border border-rule px-4 text-sm">Cancel</button>}
          </div>
        </form>
      </div>
    </main>
  );
}
