'use client';
// A6: overdue threshold per zone, in hours. Drawing zones is out of scope for the demo.
import { useCallback, useEffect, useState } from 'react';
import { Crew } from '@/components/admin/Crew';
import { CREW_MODE, SHOW_BUILDINGS } from '@/lib/ui/features';
import { Buildings } from '@/components/admin/Buildings';
import { BigTitle, CARD, FOCUS, NAV_SPACE } from '@/components/resident/ui';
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
      setMsg({ ok: true, text: `Saved. Spots in ${zone.name} turn overdue after ${h} h.` });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, COMMON_ERRORS, 'Could not save. Try again.') });
    }
    setBusy(false);
  }

  return (
    <li className={`${CARD} flex flex-col gap-2 p-[18px]`}>
      <form className="flex flex-wrap items-center gap-2.5" onSubmit={(e) => { e.preventDefault(); if (valid) save(value); }}>
        <div className="flex min-w-40 flex-1 flex-col">
          <label htmlFor={`hrs-${zone.id}`} className="text-[17px] font-semibold tracking-tight">{zone.name}</label>
          <span className="text-sm text-quiet">Overdue after, in hours</span>
        </div>
        <input
          id={`hrs-${zone.id}`}
          type="number" inputMode="decimal" min={MIN_HOURS} step={0.5}
          value={hours} onChange={(e) => { setHours(e.target.value); setMsg(null); }}
          aria-invalid={!valid}
          className="h-11 w-24 rounded-2xl border border-quiet bg-card px-3 tabular-nums"
        />
        <button type="submit" disabled={!valid || busy || value === saved} className={`h-11 flex-1 basis-32 rounded-full bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-40 ${FOCUS}`}>Save</button>
        <button type="button" onClick={() => save(DEFAULT_HOURS)} disabled={busy || saved === DEFAULT_HOURS} className={`h-11 flex-1 basis-32 rounded-full bg-[#E6E6EA] px-4 text-sm font-semibold disabled:opacity-40 ${FOCUS}`}>Use default</button>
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
    <main className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-5 pt-4 ${NAV_SPACE} lg:pb-10`}>
      <BigTitle second="Cleanup times">Settings</BigTitle>
      <p className="text-sm text-quiet">An open spot turns overdue once it has waited this long in its zone. The default is {DEFAULT_HOURS} hours.</p>
      {loaded && zones.length === 0 && <p className={`${CARD} p-5`}>No zones yet.</p>}
      <ul className="flex flex-col gap-3">
        {store && zones.map((z) => <ZoneRow key={`${z.id}:${z.overdueMinutes}`} zone={z} store={store} />)}
      </ul>
      {store && CREW_MODE && <Crew store={store} />}
      {store && SHOW_BUILDINGS && <Buildings store={store} />}
    </main>
  );
}
