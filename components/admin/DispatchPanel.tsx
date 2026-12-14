'use client';
// Dispatch side panel (A2): selected tags, on-shift contractors, Dispatch, auto-assign toggle.
import type { Profile, Tag, Zone } from '@/lib/data/types';
import { tagStatusWord } from '@/lib/ui/status';
import { ageMinutes, fmtMin, isDispatchable } from './helpers';

export interface TagFailure { tagId: string; message: string }

type Props = {
  tags: Tag[];
  zones: Zone[];
  now: string;
  contractors: Profile[];
  jobs: Map<string, number>;
  selected: string[];
  contractorId: string;
  failures: TagFailure[];
  doneNote: string | null;
  busy: boolean;
  autoAssign: boolean;
  onToggleTag: (id: string) => void;
  onSelectOverdue: () => void;
  onClear: () => void;
  onPickContractor: (id: string) => void;
  onDispatch: () => void;
  onAutoAssign: (on: boolean) => void;
};

const shortId = (id: string) => id.slice(-6);

export function DispatchPanel(p: Props) {
  const zoneName = new Map(p.zones.map((z) => [z.id, z.name]));
  const byId = new Map(p.tags.map((t) => [t.id, t]));
  const chosen = p.selected.map((id) => byId.get(id)).filter((t): t is Tag => !!t);
  const overdue = chosen.filter((t) => t.status === 'overdue').length;
  const zonesChosen = [...new Set(chosen.map((t) => zoneName.get(t.zoneId) ?? t.zoneId))];
  const waiting = p.tags.filter(isDispatchable).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const onShift = p.contractors.filter((c) => c.onShift);
  const offShift = p.contractors.filter((c) => !c.onShift);
  const target = p.contractors.find((c) => c.id === p.contractorId);
  const failed = new Map(p.failures.map((f) => [f.tagId, f.message]));

  return (
    <aside className="flex min-w-0 flex-1 basis-80 flex-col gap-3 rounded-xl border border-rule bg-card p-5" aria-label="Dispatch">
      <span className="label">Dispatch</span>
      <h2 className="text-xl font-semibold" aria-live="polite">{chosen.length} {chosen.length === 1 ? 'tag' : 'tags'} selected</h2>
      <p className="text-sm text-quiet">
        {chosen.length
          ? `${overdue} overdue · ${zonesChosen.length === 1 ? 'Zone' : 'Zones'} ${zonesChosen.join(', ')}`
          : 'Click a tag on the map, or shift-drag a box around several. On a phone, use the list below.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button onClick={p.onSelectOverdue} className="h-11 rounded-lg border border-ink px-3 text-sm font-semibold">Select all overdue</button>
        <button onClick={p.onClear} disabled={!chosen.length} className="h-11 rounded-lg border border-rule px-3 text-sm disabled:opacity-40">Clear</button>
      </div>

      <details className="rounded-lg border border-rule">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold">Pick from list ({waiting.length} waiting)</summary>
        <ul className="max-h-56 divide-y divide-rule overflow-y-auto border-t border-rule">
          {waiting.map((t) => (
            <li key={t.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1 text-sm">
                <input type="checkbox" className="size-5 accent-ink" checked={p.selected.includes(t.id)} onChange={() => p.onToggleTag(t.id)} />
                <span className="flex-1">{zoneName.get(t.zoneId) ?? t.zoneId} · #{shortId(t.id)}</span>
                <span className={`label ${t.status === 'overdue' ? 'text-overdue!' : ''}`}>{tagStatusWord(t.status)} · {fmtMin(ageMinutes(t.createdAt, p.now))}</span>
              </label>
            </li>
          ))}
          {!waiting.length && <li className="px-3 py-3 text-sm text-quiet">Nothing is waiting for a crew.</li>}
        </ul>
      </details>

      <fieldset className="flex flex-col gap-2">
        <legend className="label mb-1">Assign to · on shift</legend>
        {onShift.map((c) => (
          <label key={c.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-rule bg-card px-3 py-2 has-checked:border-ink has-checked:bg-wash">
            <input type="radio" name="contractor" className="size-5 accent-ink" checked={p.contractorId === c.id} onChange={() => p.onPickContractor(c.id)} />
            <span className="flex-1 text-sm font-semibold">{c.displayName}</span>
            <span className="label">{zoneName.get(c.zoneId ?? '') ?? 'No zone'} · {p.jobs.get(c.id) ?? 0} {(p.jobs.get(c.id) ?? 0) === 1 ? 'job' : 'jobs'}</span>
          </label>
        ))}
        {!onShift.length && <p className="text-sm text-quiet">No contractors are on shift.</p>}
        <p className="text-xs text-quiet">Crew positions are not tracked in the demo, so crew appear here as a list, not as markers on the map.</p>
        {offShift.map((c) => (
          <div key={c.id} className="flex min-h-11 items-center gap-3 rounded-lg border border-rule px-3 py-2 text-quiet">
            <span className="flex-1 text-sm">{c.displayName}</span>
            <span className="label">Off shift</span>
          </div>
        ))}
      </fieldset>

      <button
        onClick={p.onDispatch}
        disabled={p.busy || !chosen.length || !target}
        className="h-12 rounded-lg border-2 border-action-edge bg-action text-[15px] font-semibold text-on-action disabled:opacity-40"
      >
        {p.busy ? 'Dispatching…' : `Dispatch ${chosen.length} ${chosen.length === 1 ? 'tag' : 'tags'}${target ? ` to ${target.displayName}` : ''}`}
      </button>

      {(p.failures.length > 0 || p.doneNote) && (
        <div role="alert" className="flex flex-col gap-1 text-sm">
          {p.doneNote && <p>{p.doneNote}</p>}
          {p.failures.length > 0 && (
            <ul className="list-disc pl-5">
              {p.failures.map((f) => <li key={f.tagId}>Tag #{shortId(f.tagId)}: {failed.get(f.tagId)}</li>)}
            </ul>
          )}
        </div>
      )}

      <label className="mt-1 flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-5 accent-ink" checked={p.autoAssign} onChange={(e) => p.onAutoAssign(e.target.checked)} />
        <span>Auto-assign by zone<span className="block text-xs text-quiet">New tags go to the least busy on-shift contractor in the zone. Works while this tab is open.</span></span>
      </label>
    </aside>
  );
}
