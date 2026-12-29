'use client';
import { useState } from 'react';
import { COMMON_ERRORS, errorText } from '@/components/admin/helpers';
import { FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { Building, HandoverRow } from '@/lib/data/types';
import { dayOf } from '@/lib/rules/buildingReport';
import { RULES } from '@/lib/rules/config';

export const ERRORS = {
  ...COMMON_ERRORS,
  bad_label: 'Something here can’t be used. Fill in the company, and use a day up to today and whole numbers.',
  no_permission: 'Fill in who at the building agreed, and when, first.',
};
const INPUT = `min-h-11 w-full min-w-0 rounded-2xl border border-quiet bg-card px-3 text-base ${FOCUS}`;

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1"><span className="text-[15px] font-semibold tracking-tight">{label}</span>{children}{hint && <span className="text-sm text-quiet">{hint}</span>}</label>;
}

export function HandoverForm({ store, buildings, handover, onSaved, onCancel }: {
  store: DataStore; buildings: Building[]; handover?: HandoverRow; onSaved: () => void; onCancel: () => void;
}) {
  const [f, setF] = useState({
    buildingId: handover?.buildingId ?? buildings[0].id, company: handover?.company ?? '', agreedBy: handover?.agreedBy ?? '', agreedOn: handover?.agreedOn ?? '',
    where: handover?.where ?? '', access: handover?.access ?? '', minutes: handover?.minutesPerVisit?.toString() ?? '', fee: handover?.feeDollars?.toString() ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => { setF({ ...f, [k]: e.target.value }); setProblem(null); };
  const building = buildings.find((b) => b.id === f.buildingId);
  const permissionChanged = !!handover?.link && (f.company.trim() !== handover.company || f.agreedBy.trim() !== (handover.agreedBy ?? '') || f.agreedOn !== (handover.agreedOn ?? ''));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setProblem(null);
    try {
      await store.saveHandover({
        ...(handover ? { id: handover.id } : {}), buildingId: f.buildingId, company: f.company, agreedBy: f.agreedBy, agreedOn: f.agreedOn, where: f.where, access: f.access,
        ...(f.minutes.trim() ? { minutesPerVisit: Number(f.minutes) } : {}), ...(f.fee.trim() ? { feeDollars: Number(f.fee) } : {}),
      });
      onSaved();
    } catch (x) { setProblem(errorText(x, ERRORS, 'Couldn’t save. Check your signal, then try again.')); setBusy(false); }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3.5">
      {!handover && <Field label="Building"><select value={f.buildingId} onChange={set('buildingId')} className={INPUT}>{buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>}
      <Field label="Company taking it on"><input value={f.company} onChange={set('company')} maxLength={RULES.buildingNameMaxLength} required autoComplete="off" className={INPUT} /></Field>
      <fieldset className="flex flex-col gap-3.5 border-t border-rule pt-3.5">
        <legend className="float-left w-full pb-1 text-[17px] font-semibold tracking-tight">Permission to share</legend>
        <Field label="Who at the building agreed"><input value={f.agreedBy} onChange={set('agreedBy')} maxLength={RULES.buildingNameMaxLength} autoComplete="off" className={INPUT} /></Field>
        <Field label="When they agreed" hint="They agree to this company only. Both stay off the job sheet."><input type="date" value={f.agreedOn} max={dayOf(new Date().toISOString())} onChange={set('agreedOn')} className={INPUT} /></Field>
      </fieldset>
      <fieldset className="flex flex-col gap-3.5 border-t border-rule pt-3.5">
        <legend className="float-left w-full pb-1 text-[17px] font-semibold tracking-tight">On the job sheet</legend>
        <Field label="Address or stretch" hint={building?.address ? 'Leave it empty to use the building’s address.' : undefined}><input value={f.where} placeholder={building?.address} onChange={set('where')} maxLength={RULES.handoverNoteMaxLength} autoComplete="off" className={INPUT} /></Field>
        <Field label="Getting in" hint="Anyone with the link can read this, so leave out door codes."><textarea value={f.access} onChange={set('access')} maxLength={RULES.handoverNoteMaxLength} rows={2} className={`${INPUT} py-2`} /></Field>
        {building?.notes && !f.access && <button type="button" onClick={() => setF({ ...f, access: building.notes! })} className={`min-h-11 self-start rounded-full bg-[#E6E6EA] px-4 text-sm font-semibold ${FOCUS}`}>Copy the building’s notes</button>}
        <Field label="Minutes on site each visit" hint="Leave it empty to use the average of the crew’s finished rounds."><input type="number" inputMode="numeric" min={1} max={RULES.maxVisitMinutes} step={1} value={f.minutes} onChange={set('minutes')} className={INPUT} /></Field>
      </fieldset>
      <div className="border-t border-rule pt-3.5"><Field label="Fee to WSTED, in dollars" hint="Only admins see this."><input type="number" inputMode="numeric" min={1} max={RULES.maxHandoverFee} step={1} value={f.fee} onChange={set('fee')} className={INPUT} /></Field></div>
      {permissionChanged && <p role="status" className="text-sm font-semibold">Saving this switches the current link off, because the permission changed.</p>}
      {problem && <p role="alert" className="text-sm">Problem: {problem}</p>}
      <div className="flex gap-2.5">
        <button type="button" onClick={onCancel} className={`h-[50px] flex-1 rounded-full bg-ink/10 font-semibold ${FOCUS}`}>Cancel</button>
        <button type="submit" disabled={busy || !f.company.trim()} className={`h-[50px] flex-1 rounded-full bg-action font-semibold text-on-action disabled:opacity-40 ${FOCUS}`}>Save</button>
      </div>
    </form>
  );
}
