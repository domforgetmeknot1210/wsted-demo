// The team's own labels on a spot: the number chalked or stenciled beside it, and the building it belongs to.
import Link from 'next/link';
import type { Building, SpotLabels, Tag } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { SHOW_BUILDINGS } from '@/lib/ui/features';
import { FOCUS } from '@/components/resident/ui';

/** What the two fields hold while an admin is typing. Empty means no label. */
export interface LabelDraft { number: string; buildingId: string }

export const labelDraft = (t: Pick<Tag, 'spotNumber' | 'buildingId'>): LabelDraft => ({ number: t.spotNumber ? String(t.spotNumber) : '', buildingId: t.buildingId ?? '' });
export const draftLabels = (d: LabelDraft): SpotLabels => ({ spotNumber: d.number ? Number(d.number) : null, buildingId: d.buildingId || null });
export const sameLabels = (t: Pick<Tag, 'spotNumber' | 'buildingId'>, d: LabelDraft) => { const was = labelDraft(t); return was.number === d.number && was.buildingId === d.buildingId; };

/** "Number 7, Building A", or whichever of the two there is. */
export function labelWords(t: Pick<Tag, 'spotNumber' | 'buildingId'>, buildings: Building[]): string {
  return [t.spotNumber && `Number ${t.spotNumber}`, t.buildingId && (buildings.find((b) => b.id === t.buildingId)?.name ?? 'Unknown building')].filter(Boolean).join(', ');
}

export const LABEL_ERRORS: Record<string, string> = {
  number_taken: 'That number is on another spot that’s still on the street. Mark that one cleaned up, or use a new number.',
  bad_label: `A spot number goes from 1 to ${RULES.maxSpotNumber}.`,
};

const FIELD = `h-11 min-w-0 rounded-full border border-quiet bg-card text-base ${FOCUS}`;
const DIGITS = String(RULES.maxSpotNumber).length;

export function LabelFields({ value, onChange, buildings }: { value: LabelDraft; onChange: (d: LabelDraft) => void; buildings: Building[] }) {
  return (
    <div role="group" aria-label="Number and building" className="flex items-center gap-2.5">
      <input
        aria-label="Spot number" inputMode="numeric" autoComplete="off" placeholder="No." value={value.number}
        onChange={(e) => onChange({ ...value, number: e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, DIGITS) })}
        className={`${FIELD} w-[76px] shrink-0 text-center font-semibold tabular-nums placeholder:font-normal placeholder:text-quiet`}
      />
      {!SHOW_BUILDINGS ? <span className="text-sm text-quiet">The number chalked beside it</span> : buildings.length ? (
        <select aria-label="Building" value={value.buildingId} onChange={(e) => onChange({ ...value, buildingId: e.target.value })} className={`${FIELD} flex-1 px-4`}>
          <option value="">No building</option>
          {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      ) : <Link href="/admin/settings#buildings" className={`flex h-11 items-center rounded-full px-3 text-sm font-semibold underline underline-offset-4 ${FOCUS}`}>Add a building</Link>}
    </div>
  );
}

export const NO_BUILDING = 'none';

/** Which building's spots the On the street list shows: all of them, one building's, or those without one. */
export function BuildingFilter({ value, onChange, buildings }: { value: string; onChange: (v: string) => void; buildings: Building[] }) {
  return (
    <select aria-label="Show spots at" value={value} onChange={(e) => onChange(e.target.value)} className={`${FIELD} w-full px-4 font-semibold`}>
      <option value="">All spots</option>
      {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      <option value={NO_BUILDING}>No building</option>
    </select>
  );
}

/** One building's spots are walked in the order of their numbers; anything else keeps its order. */
export function atBuilding<T extends Pick<Tag, 'spotNumber' | 'buildingId'>>(spots: T[], filter: string): T[] {
  if (!filter) return [...spots]; // a copy, because the caller sorts it
  if (filter === NO_BUILDING) return spots.filter((t) => !t.buildingId);
  return spots.filter((t) => t.buildingId === filter).sort((a, b) => (a.spotNumber ?? RULES.maxSpotNumber + 1) - (b.spotNumber ?? RULES.maxSpotNumber + 1));
}
