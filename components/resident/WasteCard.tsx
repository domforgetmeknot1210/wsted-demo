// How much waste is around, in a few plain words. Colour, words and bars all say the same thing, so none stands alone.
import { wasteLevel } from '@/lib/rules/spots';

const LOOK = [
  { near: 'All clear near you', here: 'All clear here', card: 'bg-card text-ink' },
  { near: 'Mostly clean', here: 'Mostly clean', card: 'bg-[#FFF4DA] text-ink' },
  { near: 'Watch your step', here: 'Watch your step', card: 'bg-brand text-on-brand' },
  { near: 'Heavy waste here', here: 'Heavy waste here', card: 'bg-overdue text-white' },
];

export function wasteLines(spots: number, near: boolean): { title: string; line: string } {
  const n = spots === 0 ? 'No spots' : `${spots} ${spots === 1 ? 'spot' : 'spots'}`;
  return { title: LOOK[wasteLevel(spots)][near ? 'near' : 'here'], line: near ? `${n} within a 5-minute walk` : `${n} on this part of the map` };
}

export function WasteCard({ spots, near }: { spots: number; near: boolean }) {
  const level = wasteLevel(spots);
  const { title, line } = wasteLines(spots, near);
  return (
    <div data-level={level} className={`flex items-center justify-between gap-4 rounded-xl border-2 border-ink px-4 py-2.5 ${LOOK[level].card}`}>
      <div>
        <p className="text-lg font-bold leading-tight">{title}</p>
        <p className="text-sm">{line}</p>
      </div>
      <span aria-hidden="true" className="flex shrink-0 items-end gap-1">
        {[1, 2, 3].map((bar) => <span key={bar} style={{ height: bar * 9 }} className={`w-3 rounded-[3px] border-[1.5px] border-current ${bar <= level ? 'bg-current' : ''}`} />)}
      </span>
    </div>
  );
}
