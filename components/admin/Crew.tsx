'use client';
// Settings > Crew: who can open /crew. Each person has their own code, shown here once.
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CARD, FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { CrewMember } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { COMMON_ERRORS, errorText } from './helpers';

const ERRORS = { ...COMMON_ERRORS, conflict: 'That name is on the list already.', bad_label: `Use a name of up to ${RULES.crewNameMaxLength} letters.` };
const SMALL = `h-11 rounded-full bg-[#E6E6EA] px-4 text-sm font-semibold disabled:opacity-40 ${FOCUS}`;
type Asking = { member: CrewMember; what: 'renew' | 'remove' };

export function Crew({ store }: { store: DataStore }) {
  const [list, setList] = useState<CrewMember[] | null>(null);
  const [name, setName] = useState('');
  const [made, setMade] = useState<{ member: CrewMember; code: string } | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => { store.listCrew().then(setList).catch(() => setProblem('Couldn’t load the crew. Check your signal.')); }, [store]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  async function run(work: () => Promise<void>) {
    setBusy(true); setProblem(null); setMade(null);
    try { await work(); load(); } catch (e) { setProblem(errorText(e, ERRORS, 'Couldn’t save. Check your signal, then try again.')); }
    setBusy(false);
  }

  return (
    <section aria-labelledby="crew-title" className="flex flex-col gap-3">
      <h2 id="crew-title" className="text-2xl font-bold tracking-[-0.04em]">Crew</h2>
      <p className="text-sm text-quiet">Crew can log spots, clean them and see their photos. They can’t change settings, reject reports or export data.</p>
      {made && (
        <div role="status" className="flex flex-col gap-1.5 rounded-[28px] bg-ink p-[18px] text-card">
          <p className="font-semibold">{made.member.name}’s code</p>
          <p className="text-2xl font-bold tabular-nums tracking-tight select-all">{made.code}</p>
          <p className="text-sm text-[#D0D0D4]">Send it to them now: it won’t be shown again. They open {window.location.host}/crew and type it in once.</p>
        </div>
      )}
      <div className={`${CARD} flex flex-col p-[18px]`}>
        {problem && <p role="alert" className="pb-3 text-sm">Problem: {problem}</p>}
        {!list && !problem && <p role="status" className="pb-3 text-sm text-quiet">Loading…</p>}
        {list?.length === 0 && <p className="pb-3 text-sm text-quiet">Nobody yet. Add someone to get their code.</p>}
        <ul>
          {list?.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 border-b border-rule pb-3 mb-3">
              <span className="min-w-0 flex-1 text-[17px] font-semibold tracking-tight">{c.name}</span>
              <button type="button" disabled={busy} aria-label={`New code for ${c.name}`} onClick={() => setAsking({ member: c, what: 'renew' })} className={SMALL}>New code</button>
              <button type="button" disabled={busy} aria-label={`Remove ${c.name}`} onClick={() => setAsking({ member: c, what: 'remove' })} className={SMALL}>Remove</button>
            </li>
          ))}
        </ul>
        <form className="flex flex-wrap items-center gap-2.5" onSubmit={(e) => { e.preventDefault(); run(async () => { setMade(await store.addCrew(name)); setName(''); }); }}>
          <label htmlFor="crew-name" className="w-full text-[17px] font-semibold tracking-tight">Add someone</label>
          <input id="crew-name" value={name} maxLength={RULES.crewNameMaxLength} autoComplete="off" placeholder="First name" onChange={(e) => setName(e.target.value)} className={`h-11 min-w-0 flex-1 rounded-2xl border border-quiet bg-card px-3 text-base ${FOCUS}`} />
          <button type="submit" disabled={busy || !name.trim()} className={`h-11 shrink-0 rounded-full bg-action px-5 text-sm font-semibold text-on-action disabled:opacity-40 ${FOCUS}`}>Add</button>
        </form>
      </div>
      {asking && (
        <ConfirmDialog title={asking.what === 'renew' ? 'Make a new code?' : `Remove ${asking.member.name}?`} confirmLabel={asking.what === 'renew' ? 'New code' : 'Remove'} onClose={() => setAsking(null)}
          onConfirm={() => { const { member, what } = asking; setAsking(null); run(async () => { if (what === 'renew') setMade(await store.renewCrewCode(member.id)); else await store.removeCrew(member.id); }); }}>
          {asking.what === 'renew' ? 'The old code stops working, and their phone has to sign in again.' : 'Their phone is signed out at once. What they logged and cleaned keeps their name.'}
        </ConfirmDialog>
      )}
    </section>
  );
}
