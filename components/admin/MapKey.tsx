// The key under the live map, drawn from the same tokens as the map layers (lib/ui/map.ts), so a mark here looks like
// the mark on the map.
import type { ReactNode } from 'react';
import { RULES } from '@/lib/rules/config';
import { TOKENS } from '@/lib/ui/tokens';

const Mark = ({ children }: { children: ReactNode }) => <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true" className="shrink-0">{children}</svg>;
const hollow = <circle cx="11" cy="11" r="3" fill={TOKENS.ground} />;
const square = (fill: string, stroke: string = TOKENS.ink) => <rect x="4" y="4" width="14" height="14" rx="3" fill={fill} stroke={stroke} strokeWidth="2.5" />;

export const MAP_KEY: { id: string; label: string; mark: ReactNode }[] = [
  { id: 'new', label: `New, under ${RULES.agingMinutes / 60} h`, mark: <circle cx="11" cy="11" r="5" fill={TOKENS.ink} /> },
  { id: 'aging', label: `Waiting over ${RULES.agingMinutes / 60} h`, mark: <circle cx="11" cy="11" r="7" fill={TOKENS.markAging} stroke={TOKENS.ink} strokeWidth="2" /> },
  { id: 'assigned', label: 'Crew assigned', mark: <><circle cx="11" cy="11" r="7" fill={TOKENS.markAging} stroke={TOKENS.ink} strokeWidth="3" />{hollow}</> },
  { id: 'overdue', label: `Overdue, past ${RULES.overdueMinutes / 60} h`, mark: <><circle cx="11" cy="11" r="8" fill={TOKENS.overdue} />{hollow}</> },
  { id: 'cleaned', label: `Cleaned, last ${RULES.cleanedFadeMinutes / 60} h`, mark: <circle cx="11" cy="11" r="4" fill={TOKENS.cleaned} /> },
  { id: 'selected', label: 'Selected', mark: <><circle cx="11" cy="11" r="4" fill={TOKENS.ink} /><circle cx="11" cy="11" r="8.5" fill="none" stroke={TOKENS.ink} strokeWidth="3" /></> },
  { id: 'available', label: 'Drop-off', mark: square(TOKENS.ground) },
  { id: 'full', label: 'Drop-off, full', mark: square(TOKENS.ink) },
  { id: 'out', label: 'Drop-off, out of service', mark: <>{square(TOKENS.ground, TOKENS.quiet)}<path d="M7.5 7.5l7 7M14.5 7.5l-7 7" stroke={TOKENS.quiet} strokeWidth="2.5" /></> },
];

export function MapKey() {
  return (
    <ul aria-label="Map key" className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-ink">
      {MAP_KEY.map((k) => <li key={k.id} className="flex items-center gap-1.5"><Mark>{k.mark}</Mark>{k.label}</li>)}
    </ul>
  );
}
