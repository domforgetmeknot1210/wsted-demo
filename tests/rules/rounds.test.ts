import { describe, expect, it } from 'vitest';
import type { Building, Round } from '@/lib/data/types';
import { cleanOutline, editBuilding, hiddenFromPublic } from '@/lib/rules/buildings';
import { RULES } from '@/lib/rules/config';
import { roundIsStale, roundMinutes, visitsFrom } from '@/lib/rules/rounds';

const at = (time: string) => `2027-01-05T${time}:00.000Z`;
const round = (from: string, to?: string, crewId = 'ana'): Round => ({ id: `${crewId}-${from}`, buildingId: 'a', crewId, startedAt: at(from), ...(to ? { finishedAt: at(to) } : {}) });

describe('rounds', () => {
  it('times a round from Start to Finish', () => {
    expect(roundMinutes(round('13:00', '14:00'))).toBe(60);
    expect(roundMinutes(round('13:00'))).toBeNull();
  });
  it('gives no time when Finish was forgotten', () => {
    expect(RULES.roundMaxMinutes).toBe(240);
    expect(roundMinutes(round('13:00', '17:00'))).toBe(240);
    expect(roundMinutes(round('13:00', '17:01'))).toBeNull();
    expect(roundIsStale(round('13:00'), at('17:00'))).toBe(false);
    expect(roundIsStale(round('13:00'), at('17:01'))).toBe(true);
  });
  it('counts two people there at once as one visit, and their shared time once', () => {
    // 13:00 to 14:10 by two people is one visit of 70 minutes; 16:00 to 16:20 is another.
    expect(visitsFrom([round('16:00', '16:20'), round('13:30', '14:10', 'ben'), round('13:00', '14:00')])).toEqual({ visits: 2, minutes: 90, untimed: 0 });
  });
  it('counts a forgotten round as a visit without a time, and an open one not at all', () => {
    expect(visitsFrom([round('08:00', '20:00'), round('21:00')])).toEqual({ visits: 1, minutes: 0, untimed: 1 });
    expect(visitsFrom([])).toEqual({ visits: 0, minutes: 0, untimed: 0 });
  });
});

describe('a building’s details', () => {
  const square: [number, number][] = [[-73.957, 40.718], [-73.956, 40.718], [-73.956, 40.719]];
  const before: Building = { id: 'a', name: 'Sample House', address: '1 Sample St', outline: square };
  it('changes what was sent, keeps the rest, and takes off what is empty', () => {
    expect(editBuilding(before, { notes: '  Gate code \n\n\n\n on the  left ' }, 'a')).toEqual({ ...before, notes: 'Gate code \n\n on the left' });
    expect(editBuilding(before, { address: ' ', outline: [] }, 'a')).toEqual({ id: 'a', name: 'Sample House' });
    expect(editBuilding(undefined, {}, 'b')).toBeNull();
    expect(editBuilding(before, { address: 'x'.repeat(RULES.buildingAddressMaxLength + 1) }, 'a')).toBeNull();
    expect(editBuilding(before, { contact: 5 as unknown as string }, 'a')).toBeNull();
  });
  it('is off the public map until someone turns it on', () => {
    expect(editBuilding(before, { onPublicMap: 'yes' as unknown as boolean }, 'a')).not.toHaveProperty('onPublicMap');
    const on = editBuilding(before, { onPublicMap: true }, 'a')!;
    expect(hiddenFromPublic({ buildingId: 'a' }, [on])).toBe(false);
    expect(hiddenFromPublic({ buildingId: 'a' }, [editBuilding(on, { onPublicMap: false }, 'a')!])).toBe(true);
    expect(hiddenFromPublic({ buildingId: 'gone' }, [on])).toBe(true);
    expect(hiddenFromPublic({}, [])).toBe(false);
  });
  it('takes an outline of three corners or more, on the globe', () => {
    expect(cleanOutline(square)).toEqual(square);
    expect(cleanOutline([])).toEqual([]);
    expect(cleanOutline(square.slice(0, 2))).toBeNull();
    expect(cleanOutline([...square, [0, 91]])).toBeNull();
    expect(cleanOutline([...square, ['1', 2]])).toBeNull();
    expect(cleanOutline(Array(RULES.outlineMaxCorners + 1).fill(square[0]))).toBeNull();
  });
});
