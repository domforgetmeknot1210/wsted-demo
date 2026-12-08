'use client';
// A7: add, move, take out of service and back. Bag totals need drop-off logs, which the DataStore does not expose yet.
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '@/components/useStore';
import { ageMinutes, fmtMin } from '@/components/admin/helpers';
import type { Dropoff, DropoffStatus, Zone } from '@/lib/data/types';
import { zoneFor } from '@/lib/rules/geo';

const STATUS: Record<DropoffStatus, { glyph: string; word: string }> = {
  available: { glyph: '□', word: 'Available' },
  full: { glyph: '■', word: 'Full' },
  out_of_service: { glyph: '☒', word: 'Out of service' },
};

interface Form { id: string | null; name: string; lat: string; lng: string }
const BLANK: Form = { id: null, name: '', lat: '', lng: '' };
const input = 'h-11 w-full rounded-lg border border-rule bg-ground px-3';

export default function DropoffsPage() {
  const store = useStore();
  const [dropoffs, setDropoffs] = useState<Dropoff[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [now, setNow] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState<Form>(BLANK);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const [d, z] = await Promise.all([store.listDropoffs(), store.listZones()]);
      setNow(new Date().toISOString()); setDropoffs(d); setZones(z);
    } catch { /* signed out mid-load */ }
    setLoaded(true);
  }, [store]);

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
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save.'); }
    setBusy(false);
  }

  async function setStatus(d: Dropoff, status: DropoffStatus) {
    if (!store) return;
    setError(null); setNote(null);
    try {
      await store.setDropoffStatus(d.id, status);
      setNote(`${d.name} is now ${STATUS[status].word.toLowerCase()}.`);
      await load();
    } catch (err) { setError(`${d.name}: ${err instanceof Error ? err.message : 'could not change status.'}`); }
  }

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-3xl font-bold">Drop-offs</h1>
        <span className="label">{dropoffs.length} drop-offs · demo data</span>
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
                  <th scope="col" className="border-b border-rule p-2 text-left font-normal">Actions</th>
                </tr>
              </thead>
              <tbody>
                {dropoffs.map((d) => (
                  <tr key={d.id}>
                    <th scope="row" className="border-b border-rule py-2 pr-2 text-left font-semibold">
                      {d.name}
                      <span className="label mt-0.5 block normal-case">{d.point.lat.toFixed(4)}, {d.point.lng.toFixed(4)}</span>
                    </th>
                    <td className="border-b border-rule p-2">{zoneName(d.zoneId)}</td>
                    <td className="border-b border-rule p-2"><span aria-hidden>{STATUS[d.status].glyph}</span> {STATUS[d.status].word}</td>
                    <td className="border-b border-rule p-2 font-mono text-xs">{d.lastServicedAt ? `${fmtMin(ageMinutes(d.lastServicedAt, now))} ago` : 'Never'}</td>
                    <td className="border-b border-rule p-2">
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => { setForm({ id: d.id, name: d.name, lat: String(d.point.lat), lng: String(d.point.lng) }); setError(null); setNote(null); }} className="h-11 rounded-lg border border-rule px-3">Edit or move</button>
                        {d.status === 'out_of_service'
                          ? <button onClick={() => setStatus(d, 'available')} className="h-11 rounded-lg border border-ink px-3 font-semibold">Back in service</button>
                          : <button onClick={() => setStatus(d, 'out_of_service')} className="h-11 rounded-lg border border-ink px-3 font-semibold">Take out of service</button>}
                      </div>
                    </td>
                  </tr>
                ))}
                {loaded && !dropoffs.length && <tr><td colSpan={5} className="p-3 text-quiet">No drop-offs yet. Press Reset demo, or add one.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-[13px] leading-snug text-quiet">Bags collected and the full service history are not shown yet: the app has no drop-off log read for admins. Last serviced comes from the drop-off record.</p>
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
            <button type="submit" disabled={busy || !store} className="h-11 rounded-lg bg-blue px-4 text-sm font-semibold text-ground disabled:opacity-40">{form.id ? 'Save move' : 'Add drop-off'}</button>
            {form.id && <button type="button" onClick={() => { setForm(BLANK); setError(null); }} className="h-11 rounded-lg border border-rule px-4 text-sm">Cancel</button>}
          </div>
        </form>
      </div>
    </main>
  );
}
