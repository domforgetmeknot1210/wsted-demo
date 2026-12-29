'use client';
// Settings > Buildings: the list a spot can be labeled with. Add one, or fix its name.
import { useCallback, useEffect, useState } from 'react';
import { CARD, FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { Building } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { COMMON_ERRORS, errorText } from './helpers';

const ERRORS = { ...COMMON_ERRORS, conflict: 'That building is on the list already.', bad_label: `Use a name of up to ${RULES.buildingNameMaxLength} letters.` };

function NameForm({ store, building, onSaved }: { store: DataStore; building?: Building; onSaved: () => void }) {
  const [name, setName] = useState(building?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const id = `building-${building?.id ?? 'new'}`;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const b = await store.saveBuilding({ id: building?.id, name });
      setName(building ? b.name : ''); setMsg(building ? 'Saved.' : `Added ${b.name}.`); onSaved();
    } catch (x) { setMsg(errorText(x, ERRORS, 'Couldn’t save. Check your signal, then try again.')); }
    setBusy(false);
  }
  return (
    <form onSubmit={save} className="flex flex-wrap items-center gap-2.5">
      <label htmlFor={id} className={building ? 'sr-only' : 'w-full text-[17px] font-semibold tracking-tight'}>{building ? `Name of ${building.name}` : 'Add a building'}</label>
      <input id={id} value={name} maxLength={RULES.buildingNameMaxLength} autoComplete="off" onChange={(e) => { setName(e.target.value); setMsg(null); }} className={`h-11 min-w-0 flex-1 rounded-2xl border border-quiet bg-card px-3 text-base ${FOCUS}`} />
      <button type="submit" disabled={busy || !name.trim() || name === building?.name} className={`h-11 shrink-0 rounded-full bg-action px-5 text-sm font-semibold text-on-action disabled:opacity-40 ${FOCUS}`}>{building ? 'Rename' : 'Add'}</button>
      {msg && <p role="status" className="w-full text-sm">{msg}</p>}
    </form>
  );
}

export function Buildings({ store }: { store: DataStore }) {
  const [list, setList] = useState<Building[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => { store.listBuildings().then((b) => { setList(b); setFailed(false); }).catch(() => setFailed(true)); }, [store]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  return (
    <section id="buildings" aria-labelledby="buildings-title" className="flex flex-col gap-3">
      <h2 id="buildings-title" className="text-2xl font-bold tracking-[-0.04em]">Buildings</h2>
      <p className="text-sm text-quiet">Label a spot with its building in Spots, then see that building’s month under Building report. Only admins see these names.</p>
      <div className={`${CARD} flex flex-col gap-3.5 p-[18px]`}>
        {failed && <p role="alert" className="text-sm">Problem: couldn’t load the buildings. Check your signal.</p>}
        {list?.map((b) => <NameForm key={`${b.id}:${b.name}`} store={store} building={b} onSaved={load} />)}
        <NameForm store={store} onSaved={load} />
      </div>
    </section>
  );
}
