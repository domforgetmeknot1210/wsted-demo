// How much waste is around, as the heading of the map: a few plain words, then the count.
import { wasteLevel } from '@/lib/rules/spots';
import { BigTitle } from './ui';

const TITLE = ['All clear', 'Mostly clean', 'Watch your step', 'Heavy waste'];

export function wasteLines(spots: number, near: boolean): { title: string; line: string } {
  const n = spots === 0 ? 'No spots' : `${spots} ${spots === 1 ? 'spot' : 'spots'}`;
  return { title: TITLE[wasteLevel(spots)], line: `${n} ${near ? 'nearby' : 'in view'}` };
}

export function WasteCard({ spots, near }: { spots: number; near: boolean }) {
  const { title, line } = wasteLines(spots, near);
  return <div data-level={wasteLevel(spots)}><BigTitle second={line}>{title}</BigTitle></div>;
}
