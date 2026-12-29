'use client';
// Settings > Buildings: the clients the team cleans for. Only admins see the details; the crew sees names.
import { useCallback, useEffect, useState } from 'react';
import { CARD, FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { Building } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { COMMON_ERRORS, errorText } from './helpers';
import { OutlineMap } from './OutlineMap';

const ERRORS = { ...COMMON_ERRORS, conflict: 'That building is on the list already.', bad_label: 'It needs a name, and an outline needs three corners or more.' };
const FIELD = `w-full rounded-2xl border border-quiet bg-card px-3 text-base ${FOCUS}`;
const SMALL = `h-11 rounded-full border border-ink bg-card px-4 text-sm font-semibold disabled:opacity-40 ${FOCUS}`;
const SAVE = `h-11 shrink-0 rounded-full bg-action px-5 text-sm font-semibold text-on-action disabled:opacity-40 ${FOCUS}`;
const NO_SAVE = 'Couldn’t save. Check your signal, then try again.';

function AddBuilding({ store, onSaved }: { store: DataStore; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try { const b = await store.saveBuilding({ name }); setName(''); setMsg(`Added ${b.name}. Open it to fill in the rest.`); onSaved(); } catch (x) { setMsg(errorText(x, ERRORS, NO_SAVE)); }
    setBusy(false);
  }
  return (
    <form onSubmit={save} className="flex flex-wrap items-center gap-2.5">
      <label htmlFor="building-new" className="w-full text-[17px] font-semibold tracking-tight">Add a building</label>
      <input id="building-new" value={name} maxLength={RULES.buildingNameMaxLength} autoComplete="off" onChange={(e) => { setName(e.target.value); setMsg(null); }} className={`${FIELD} h-11 min-w-0 !w-auto flex-1`} />
      <button type="submit" disabled={busy || !name.trim()} className={SAVE}>Add</button>
      {msg && <p role="status" className="w-full text-sm">{msg}</p>}
    </form>
  );
}

function BuildingForm({ store, building, onSaved }: { store: DataStore; building: Building; onSaved: () => void }) {
  const [draft, setDraft] = useState({ name: building.name, address: building.address ?? '', contact: building.contact ?? '', notes: building.notes ?? '', outline: building.outline ?? [], onPublicMap: building.onPublicMap === true });
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const set = (change: Partial<typeof draft>) => { setDraft((d) => ({ ...d, ...change })); setMsg(null); };
  const id = (field: string) => `building-${building.id}-${field}`;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try { await store.saveBuilding({ id: building.id, ...draft }); setMsg('Saved.'); onSaved(); } catch (x) { setMsg(errorText(x, ERRORS, NO_SAVE)); }
    setBusy(false);
  }
  const corners = draft.outline.length;
  const label = 'text-sm font-semibold';
  return (
    <form onSubmit={save} className="flex flex-col gap-3 pb-2 pt-1">
      <div><label htmlFor={id('name')} className={label}>Name</label><input id={id('name')} value={draft.name} maxLength={RULES.buildingNameMaxLength} autoComplete="off" onChange={(e) => set({ name: e.target.value })} className={`${FIELD} h-11`} /></div>
      <div><label htmlFor={id('address')} className={label}>Address</label><input id={id('address')} value={draft.address} maxLength={RULES.buildingAddressMaxLength} autoComplete="off" onChange={(e) => set({ address: e.target.value })} className={`${FIELD} h-11`} /></div>
      <div><label htmlFor={id('contact')} className={label}>Contact</label><textarea id={id('contact')} rows={2} value={draft.contact} maxLength={RULES.buildingNotesMaxLength} onChange={(e) => set({ contact: e.target.value })} className={`${FIELD} py-2`} /></div>
      <div><label htmlFor={id('notes')} className={label}>Access notes</label><textarea id={id('notes')} rows={3} value={draft.notes} maxLength={RULES.buildingNotesMaxLength} onChange={(e) => set({ notes: e.target.value })} className={`${FIELD} py-2`} /></div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <p className={label}>Outline <span className="font-normal text-quiet">{corners ? `${corners} ${corners === 1 ? 'corner' : 'corners'}` : 'not drawn'}</span></p>
          <button type="button" aria-expanded={drawing} onClick={() => setDrawing(!drawing)} className={SMALL}>{drawing ? 'Hide map' : corners ? 'Change' : 'Draw it'}</button>
        </div>
        {drawing && (
          <>
            <p className="text-sm text-quiet">Zoom in, then tap each corner in order. Three or more make an outline.</p>
            <OutlineMap value={draft.outline} onCorner={(c) => { setDraft((d) => (d.outline.length < RULES.outlineMaxCorners ? { ...d, outline: [...d.outline, c] } : d)); setMsg(null); }} className="h-72 overflow-hidden rounded-3xl bg-rule" />
            <div className="flex gap-2.5">
              <button type="button" disabled={!corners} onClick={() => set({ outline: draft.outline.slice(0, -1) })} className={`${SMALL} flex-1`}>Undo corner</button>
              <button type="button" disabled={!corners} onClick={() => set({ outline: [] })} className={`${SMALL} flex-1`}>Start over</button>
            </div>
          </>
        )}
      </div>
      <div>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span id={id('map')} className={label}>Show on the resident map</span>
          <button type="button" role="switch" aria-checked={draft.onPublicMap} aria-labelledby={id('map')} onClick={() => set({ onPublicMap: !draft.onPublicMap })} className={`flex h-11 items-center rounded-full ${FOCUS}`}>
            <span aria-hidden="true" className={`flex h-8 w-14 items-center rounded-full border-2 border-ink px-1 ${draft.onPublicMap ? 'justify-end bg-ink' : 'bg-card'}`}><span className={`size-5 rounded-full ${draft.onPublicMap ? 'bg-card' : 'bg-ink'}`} /></span>
          </button>
        </div>
        <p className="text-sm text-quiet">{draft.onPublicMap ? 'On: anyone can see this building’s spots. Only turn it on once the client agrees.' : 'Off: this building’s spots stay off the resident map. A neighbor still sees the ones they logged.'}</p>
      </div>
      <button type="submit" disabled={busy || !draft.name.trim()} className={`${SAVE} self-start`}>{busy ? 'Saving…' : 'Save building'}</button>
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </form>
  );
}

export function Buildings({ store }: { store: DataStore }) {
  const [list, setList] = useState<Building[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => { store.listBuildings().then((b) => { setList(b); setFailed(false); }).catch(() => setFailed(true)); }, [store]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  return (
    <section id="buildings" aria-labelledby="buildings-title" className="flex flex-col gap-3">
      <h2 id="buildings-title" className="text-2xl font-bold tracking-[-0.04em]">Buildings</h2>
      <p className="text-sm text-quiet">A spot joins a building when the crew logs it on a round there, or when you label it in Spots. Only admins see the details. The crew sees the name.</p>
      <div className={`${CARD} flex flex-col gap-3.5 p-[18px]`}>
        {failed && <p role="alert" className="text-sm">Problem: couldn’t load the buildings. Check your signal.</p>}
        {!!list?.length && (
          <ul className="flex flex-col divide-y divide-rule">
            {list.map((b) => (
              <li key={b.id}>
                <button type="button" aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)} className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl py-2 text-left ${FOCUS}`}>
                  <span className="min-w-0">
                    <span className="block text-[17px] font-semibold tracking-tight">{b.name}</span>
                    <span className="block text-sm text-quiet">{b.address ?? 'No address yet'}{b.onPublicMap && '. On the resident map'}</span>
                  </span>
                  <span aria-hidden="true" className="text-sm font-semibold">{open === b.id ? 'Close' : 'Edit'}</span>
                </button>
                {open === b.id && <BuildingForm store={store} building={b} onSaved={load} />}
              </li>
            ))}
          </ul>
        )}
        <AddBuilding store={store} onSaved={load} />
      </div>
    </section>
  );
}
