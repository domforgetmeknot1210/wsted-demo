'use client';
// One handover: its permission, its private link, how far it has got, and the job sheet to check before sending.
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { errorText } from '@/components/admin/helpers';
import { CARD, FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { Building, HandoverRow, HandoverStatus, JobSheet } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { HANDOVER_STATUSES, hasPermission } from '@/lib/rules/handover';
import { ERRORS, HandoverForm } from './HandoverForm';
import { dayWords, JobSheetView } from './JobSheetView';

const SMALL = `min-h-11 rounded-full bg-[#E6E6EA] px-4 text-sm font-semibold disabled:opacity-40 ${FOCUS}`;
const WORDS: Record<HandoverStatus, string> = { draft: 'Draft', sent: 'Sent', quoted: 'Quoted', signed: 'Signed', paid: 'Paid' };
type Ask = 'renew' | 'end' | 'delete';
const ASKS: Record<Ask, { title: string; yes: string; text: string }> = {
  renew: { title: 'Make a new link?', yes: 'New link', text: 'The old link stops working at once.' },
  end: { title: 'Switch the link off?', yes: 'Switch off', text: 'The company can’t open the job sheet any more. A page they already have open, or printed, stays with them.' },
  delete: { title: 'Delete this handover?', yes: 'Delete', text: 'Its permission, status and fee are deleted, and its link stops working. The building and its spots stay.' },
};

export function HandoverCard({ store, handover: h, buildings, onChange }: { store: DataStore; handover: HandoverRow; buildings: Building[]; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<Ask | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState<JobSheet | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [openedAt] = useState(() => new Date().toISOString());

  const name = buildings.find((b) => b.id === h.buildingId)?.name ?? 'Unknown building';
  const allowed = hasPermission(h);
  const on = !!h.link && h.link.expiresAt > openedAt;
  const last = h.steps.at(-1)!;

  async function run(work: () => Promise<void>) {
    setBusy(true); setProblem(null);
    try { await work(); onChange(); } catch (e) { setProblem(errorText(e, ERRORS, 'Couldn’t save. Check your signal, then try again.')); }
    setBusy(false);
  }
  const makeLink = () => run(async () => { const { token } = await store.makeHandoverLink(h.id); setCopied(false); setLink(`${window.location.origin}/job#${token}`); });
  const confirmed: Record<Ask, () => void> = {
    renew: makeLink,
    end: () => run(async () => { await store.endHandoverLink(h.id); setLink(null); }),
    delete: () => run(() => store.deleteHandover(h.id)),
  };

  return (
    <section aria-label={`${name}, ${h.company}`} className="flex flex-col gap-3.5">
      <div className={`${CARD} flex flex-col gap-3.5 p-[18px] print:hidden`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold leading-tight tracking-[-0.04em] break-words">{name}</h2>
            <p className="break-words">to {h.company}</p>
            {h.feeDollars && <p className="text-sm text-quiet">Fee ${h.feeDollars.toLocaleString('en-US')}</p>}
          </div>
          <button type="button" onClick={() => setEditing(!editing)} aria-expanded={editing} className={`${SMALL} shrink-0`}>Edit</button>
        </div>
        {editing && <HandoverForm store={store} buildings={buildings} handover={h} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); setLink(null); setSheet(null); onChange(); }} />}
        {!editing && (
          <>
            <p className="text-sm">{allowed
              ? <>{h.agreedBy} agreed on {dayWords(`${h.agreedOn}T12:00:00Z`)}.</>
              : <><span aria-hidden="true" className="mr-1.5 inline-flex size-5 items-center justify-center rounded-full border-2 border-ink text-xs font-bold">!</span>No permission yet, so there is no link. Press Edit to add who agreed, and when.</>}</p>
            <div role="group" aria-label="Status" className="flex flex-col gap-1.5">
              <div className="grid grid-cols-5 rounded-full bg-[#E6E6EA] p-1">
                {HANDOVER_STATUSES.map((s) => <button key={s} type="button" aria-pressed={h.status === s} disabled={busy || (!allowed && s !== 'draft')} onClick={() => run(async () => { await store.setHandoverStatus(h.id, s); })} className={`h-11 rounded-full text-[13px] font-semibold disabled:opacity-40 ${FOCUS} ${h.status === s ? 'bg-ink text-card' : ''}`}>{WORDS[s]}</button>)}
              </div>
              <p className="text-sm text-quiet">{WORDS[last.to]} since {dayWords(last.at)}</p>
            </div>
            {link && (
              <div role="status" className="flex flex-col gap-2 rounded-[22px] bg-ink p-[18px] text-card">
                <p className="font-semibold">Private link for {h.company}</p>
                <p className="break-all text-sm select-all">{link}</p>
                <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setProblem('Couldn’t copy it. Press and hold the link instead.'))} className="h-11 rounded-full bg-card px-5 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-card">{copied ? 'Copied' : 'Copy link'}</button>
                <p className="text-sm text-[#D0D0D4]">Copy it now: it won’t be shown again. It works for {RULES.jobSheetLinkDays} days. Nothing has been sent.</p>
              </div>
            )}
            {h.link && <p className="text-sm">{on ? `The link works until ${dayWords(h.link.expiresAt)}.` : `The link expired on ${dayWords(h.link.expiresAt)}.`}</p>}
            {problem && <p role="alert" className="text-sm">Problem: {problem}</p>}
            <div className="flex flex-wrap gap-2.5">
              <button type="button" disabled={busy} aria-expanded={!!sheet} onClick={() => (sheet ? setSheet(null) : run(async () => { setSheet(await store.getJobSheetPreview(h.id)); }))} className={SMALL}>{sheet ? 'Close job sheet' : 'Check job sheet'}</button>
              {allowed && <button type="button" disabled={busy} onClick={() => (on ? setAsking('renew') : makeLink())} className={SMALL}>{h.link ? 'New link' : 'Make link'}</button>}
              {on && <button type="button" disabled={busy} onClick={() => setAsking('end')} className={SMALL}>Switch link off</button>}
              <button type="button" disabled={busy} onClick={() => setAsking('delete')} className={SMALL}>Delete</button>
            </div>
          </>
        )}
      </div>
      {sheet && !editing && <JobSheetView sheet={sheet} />}
      {asking && <ConfirmDialog title={ASKS[asking].title} confirmLabel={ASKS[asking].yes} onClose={() => setAsking(null)} onConfirm={() => { setAsking(null); confirmed[asking](); }}>{ASKS[asking].text}</ConfirmDialog>}
    </section>
  );
}
