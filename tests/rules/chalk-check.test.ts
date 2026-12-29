import { describe, expect, it } from 'vitest';
import { chalkFlags, chalkWords, readChalk, type ChalkRead } from '@/lib/rules/chalkCheck';

const seen = (over: Partial<ChalkRead> = {}): ChalkRead => ({ photo: 'clear', ring: 'yes', tick: 'no', waste: 'yes', number: 7, ...over });
const logged = { did: 'logged', spotNumber: 7 } as const, cleaned = { did: 'cleaned', spotNumber: 7 } as const;

describe('reading the answer', () => {
  it('keeps known values and turns the rest into "can’t tell"', () => {
    expect(readChalk({ photo: 'clear', ring: 'yes', tick: 'maybe', waste: true, number: 7, extra: 1 })).toEqual({ photo: 'clear', ring: 'yes', tick: 'unsure', waste: 'unsure', number: 7 });
    for (const number of ['7', 0, -1, 7.5, 10000, NaN, null]) expect(readChalk({ number })).not.toHaveProperty('number');
    for (const junk of [null, undefined, 'a tick', 7, []]) expect(readChalk(junk)).toBeNull();
  });
});

describe('photo and tap', () => {
  it('has nothing to say when they agree', () => {
    expect(chalkFlags(logged, seen())).toEqual([]);
    expect(chalkFlags(cleaned, seen({ tick: 'yes', waste: 'no' }))).toEqual([]);
  });
  it('flags each way they can disagree', () => {
    expect(chalkFlags(logged, seen({ tick: 'yes' }))).toEqual(['already_ticked']);
    expect(chalkFlags(logged, seen({ waste: 'no' }))).toEqual(['no_waste']);
    expect(chalkFlags(cleaned, seen({ waste: 'no' }))).toEqual(['no_tick']);
    expect(chalkFlags(cleaned, seen({ tick: 'yes' }))).toEqual(['waste_left']);
    expect(chalkFlags(cleaned, seen({ tick: 'yes', waste: 'no', number: 1 }))).toEqual(['other_number']);
  });
  it('never flags what it could not tell, a poor photo or a missing answer', () => {
    for (const tap of [logged, cleaned]) {
      expect(chalkFlags(tap, seen({ tick: 'unsure', waste: 'unsure', number: undefined }))).toEqual([]);
      for (const photo of ['blurry', 'dark'] as const) expect(chalkFlags(tap, seen({ photo, tick: tap.did === 'logged' ? 'yes' : 'no', number: 3 }))).toEqual([]);
      expect(chalkFlags(tap, null)).toEqual([]);
    }
    expect(chalkFlags({ did: 'logged' }, seen({ number: 3 }))).toEqual([]);
  });
  it('says which numbers differ', () => {
    expect(chalkWords('other_number', cleaned, seen({ number: 1 }))).toBe('Saved as number 7, but the chalk looks like 1.');
  });
});
