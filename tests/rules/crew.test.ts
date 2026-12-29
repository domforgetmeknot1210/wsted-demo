import { describe, expect, it } from 'vitest';
import type { CrewRecord } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { cleanCrewCode, cleanCrewName, crewByCode, hashCrewCode, holdNumber, nearestFirst, newCrewCode } from '@/lib/rules/crew';

describe('crew codes', () => {
  it('are long, random and free of letters that look alike', () => {
    const codes = Array.from({ length: 200 }, newCrewCode);
    expect(new Set(codes).size).toBe(200);
    for (const c of codes) expect(c).toMatch(/^[2-9A-HJKMNP-Z]{4}(-[2-9A-HJKMNP-Z]{4}){2}$/);
  });
  it('can be typed with small letters, spaces or no dashes', () => {
    for (const typed of ['K7QM-2XPD-9RTA', 'k7qm2xpd9rta', ' k7qm 2xpd 9rta ']) expect(cleanCrewCode(typed)).toBe('K7QM2XPD9RTA');
    for (const typed of ['', 'K7QM', 'K7QM-2XPD-9RT0', 'K7QM-2XPD-9RTAA', null, 7, {}]) expect(cleanCrewCode(typed)).toBeNull();
  });
  it('find the person they belong to, from the hash alone', async () => {
    const [a, b] = [newCrewCode(), newCrewCode()];
    const list: CrewRecord[] = await Promise.all([a, b].map(async (c, i) => ({ id: `c${i}`, name: `N${i}`, addedAt: '', codeHash: await hashCrewCode(cleanCrewCode(c)!) })));
    expect((await crewByCode(list, b.toLowerCase()))?.id).toBe('c1');
    expect(await crewByCode(list, newCrewCode())).toBeUndefined();
    expect(await crewByCode(list, list[0].codeHash)).toBeUndefined();
  });
});

it('names are short and tidy', () => {
  expect(cleanCrewName('  Ana   Ruiz ')).toBe('Ana Ruiz');
  expect([' ', 'x'.repeat(RULES.crewNameMaxLength + 1), 5, undefined].map(cleanCrewName)).toEqual([null, null, null, null]);
});

describe('chalk numbers', () => {
  it('start at 1 and stay with one person until used', () => {
    const a = holdNumber(undefined, 'ana', []);
    expect(a.number).toBe(1);
    expect(holdNumber(a.row, 'ana', []).number).toBe(1);
    expect(holdNumber(a.row, 'ben', []).number).toBe(2);
  });
  it('keep counting up after a spot is cleaned, and pass over numbers on the street', () => {
    const first = holdNumber(undefined, 'ana', []).row;
    const used = { ...first, held: {} };
    expect(holdNumber(used, 'ana', []).number).toBe(2);
    expect(holdNumber(used, 'ana', [2, 3]).number).toBe(4);
  });
  it('move on when an admin gave the held number to a spot', () => {
    expect(holdNumber(holdNumber(undefined, 'ana', []).row, 'ana', [1]).number).toBe(2);
  });
  it('begin again after the last number, past the ones in use', () => {
    const row = { id: 'numbers' as const, next: RULES.maxSpotNumber, held: { ben: 1 } };
    const last = holdNumber(row, 'ana', []);
    expect(last.number).toBe(RULES.maxSpotNumber);
    expect(holdNumber({ ...last.row, held: { ben: 1 } }, 'ana', [2]).number).toBe(3);
  });
});

it('the nearest spot comes first, or the oldest when the phone has no place', () => {
  const spots = [{ id: 'far', point: { lat: 40.72, lng: -73.95 }, createdAt: '1' }, { id: 'near', point: { lat: 40.71, lng: -73.95 }, createdAt: '2' }];
  expect(nearestFirst(spots, { lat: 40.7101, lng: -73.95 }).map((s) => s.id)).toEqual(['near', 'far']);
  expect(nearestFirst(spots, null).map((s) => s.id)).toEqual(['far', 'near']);
});
