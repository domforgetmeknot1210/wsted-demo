// Made-up crew photos for trying the chalk check on the admin side, samples build only. The pictures are drawn on screen
// from `drawn`, because nobody has taken real ones yet, and each answer is made up too. No AI service is called.
import type { CrewTap } from '@/lib/rules/chalkCheck';

export interface ChalkSample {
  id: string;
  place: string;
  by: string;
  tap: CrewTap;
  drawn: { waste: boolean; tick: boolean; number: number };
  answer: Record<string, unknown>;
}

const clear = { photo: 'clear', ring: 'yes' };
export const CHALK_SAMPLES: ChalkSample[] = [
  { id: 'no-tick', place: 'Greenpoint', by: 'Ana', tap: { did: 'cleaned', spotNumber: 12 }, drawn: { waste: false, tick: false, number: 12 }, answer: { ...clear, tick: 'no', waste: 'no', number: 12 } },
  { id: 'left', place: 'North Side', by: 'Ben', tap: { did: 'cleaned', spotNumber: 14 }, drawn: { waste: true, tick: false, number: 14 }, answer: { ...clear, tick: 'no', waste: 'yes', number: 14 } },
  { id: 'other', place: 'South Side', by: 'Ana', tap: { did: 'cleaned', spotNumber: 17 }, drawn: { waste: false, tick: true, number: 11 }, answer: { ...clear, tick: 'yes', waste: 'no', number: 11 } },
  { id: 'ticked', place: 'East Williamsburg', by: 'Ben', tap: { did: 'logged', spotNumber: 18 }, drawn: { waste: false, tick: true, number: 18 }, answer: { ...clear, tick: 'yes', waste: 'no', number: 18 } },
  // These two agree, or can't be judged, so an admin never sees them.
  { id: 'fine', place: 'Greenpoint', by: 'Ana', tap: { did: 'logged', spotNumber: 19 }, drawn: { waste: true, tick: false, number: 19 }, answer: { ...clear, tick: 'no', waste: 'yes', number: 19 } },
  { id: 'dark', place: 'North Side', by: 'Ben', tap: { did: 'cleaned', spotNumber: 20 }, drawn: { waste: false, tick: true, number: 20 }, answer: { photo: 'dark', ring: 'unsure', tick: 'no', waste: 'unsure', number: null } },
];
