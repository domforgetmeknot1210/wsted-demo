'use client';
// A6: overdue threshold per zone, in hours. Drawing zones is out of scope for the demo.
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '@/components/useStore';
import type { DataStore } from '@/lib/data/DataStore';
import type { Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { COMMON_ERRORS, errorText } from '@/components/admin/helpers';

const DEFAULT_HOURS = RULES.overdueMinutes / 60;
const MIN_HOURS = 0.5;

function ZoneRow({ zone, store }: { zone: Zone; store: DataStore }) {
  const saved = zone.overdueMinutes / 60;
  const [hours, setHours] = useState(String(saved));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const value = Number(hours);
  const valid = hours.trim() !== '' && Number.isFinite(value) && value >= MIN_HOURS;

  async function save(h: number) {
    setBusy(true);
    try {
      await store.upsertZone({ ...zone, overdueMinutes: Math.round(h * 60) });
      setHours(String(h));
      setMsg({ ok: true, text: `Saved. Tags in ${zone.name} turn overdue after ${h} h.` });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, COMMON_ERRORS, 'Could not save. Try again.') });
    }
    setBusy(false);
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-rule bg-card p-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (valid) save(value); }}>
        <div className="flex min-w-40 flex-1 flex-col gap-1">
          <label htmlFor={`hrs-${zone.id}`} className="font-semibold">{zone.name}</label>
          <span className="label">Overdue after · hours · default {DEFAULT_HOURS}</span>
        </div>
        <input
          id={`hrs-${zone.id}`}
          type="number" inputMode="decimal" min={MIN_HOURS} step={0.5}
          value={hours} onChange={(e) => { setHours(e.target.value); setMsg(null); }}
          aria-invalid={!valid}
          className="h-11 w-28 rounded-lg border border-rule bg-ground px-3 font-mono"
        />
        <button type="submit" disabled={!valid || busy || value === saved} className="h-11 rounded-lg border-2 border-action-edge bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-40">Save</button>
        <button type="button" onClick={() => save(DEFAULT_HOURS)} disabled={busy || saved === DEFAULT_HOURS} className="h-11 rounded-lg border border-ink px-4 text-sm font-semibold disabled:opacity-40">Use default</button>
      </form>
      {!valid && <p role="alert" className="text-sm">Enter at least {MIN_HOURS} hours.</p>}
      {msg && <p role="status" className="text-sm">{msg.text}</p>}
    </li>
  );
}

export default function SettingsPage() {
  const store = useStore();
  const [zones, setZones] = useState<Zone[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    try { setZones(await store.listZones()); } catch { /* signed out mid-load */ }
    setLoaded(true);
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('zones', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-3xl font-bold">Zones and cleanup times</h1>
        <span className="label">demo data</span>
      </div>
      <p className="text-quiet">An open tag turns overdue once it has waited this long in its zone. The default is {DEFAULT_HOURS} hours. Zone outlines are fixed in the demo.</p>
      {loaded && zones.length === 0 && <p className="rounded-xl border border-rule bg-card p-6">No zones yet. Press Reset demo.</p>}
      <ul className="flex flex-col gap-3">
        {store && zones.map((z) => <ZoneRow key={`${z.id}:${z.overdueMinutes}`} zone={z} store={store} />)}
      </ul>
    </main>
  );
}
