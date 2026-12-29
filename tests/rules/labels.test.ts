import { describe, expect, it } from 'vitest';
import type { Tag } from '@/lib/data/types';
import { cleanBuildingName, cleanSpotNumber, numberTaken, sortBuildings } from '@/lib/rules/labels';

const spot = (id: string, x: Partial<Tag> = {}) => ({ id, status: 'open', live: true, spotNumber: 4, buildingId: 'a', ...x }) as Tag;

describe('spot numbers', () => {
  it('takes whole numbers from 1 to 999 and nothing else', () => {
    expect([1, 999].map(cleanSpotNumber)).toEqual([1, 999]);
    for (const bad of [0, 1000, 1.5, -1, NaN, '7', null, {}]) expect(cleanSpotNumber(bad)).toBeNull();
  });
  it('one number, one spot still on the street, at each building', () => {
    expect(numberTaken(spot('x'), [spot('y')])).toBe(true);
    expect(numberTaken(spot('x'), [spot('y', { status: 'reported' })])).toBe(true);
    expect(numberTaken(spot('x'), [spot('x')])).toBe(false);
    expect(numberTaken(spot('x'), [spot('y', { buildingId: 'b' }), spot('z', { spotNumber: 5 }), spot('w', { buildingId: undefined })])).toBe(false);
    expect(numberTaken(spot('x', { buildingId: undefined }), [spot('y', { buildingId: undefined })])).toBe(true);
    expect(numberTaken(spot('x', { spotNumber: undefined }), [spot('y', { spotNumber: undefined })])).toBe(false);
  });
  it('a closed spot gives its number back, and a test never holds a real one', () => {
    expect(numberTaken(spot('x'), [spot('y', { status: 'cleaned' }), spot('z', { test: true })])).toBe(false);
    expect(numberTaken(spot('x', { status: 'cleaned' }), [spot('y')])).toBe(false);
  });
});

it('building names are one short line, sorted the way people count', () => {
  expect(cleanBuildingName('  12  Example\nStreet ')).toBe('12 Example Street');
  for (const bad of ['', '   ', 'x'.repeat(61), 7, null]) expect(cleanBuildingName(bad)).toBeNull();
  expect(sortBuildings([{ id: '1', name: '100 A St' }, { id: '2', name: '20 A St' }]).map((b) => b.id)).toEqual(['2', '1']);
});
