import { describe, expect, it } from 'vitest';
import type { TrainingRow, TrainingSpot } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import {
  cleanAnswer, cleanInitials, cleanTrainingDetails, raterAgreement, settledBy, splitTraining, toTrainingRow, trainingCsv, trainingGoals, trainingState,
} from '@/lib/rules/training';

const good = { kind: 'waste', place: 'curb', wet: true, dark: false, inches: 7.6, pieces: 3, marker: 'plate' };
const A = { size: 'small', cleaning: 'easy' } as const;
const B = { size: 'medium', cleaning: 'easy' } as const;
const rated = (by: string, a: typeof A | typeof B) => ({ ...a, by, at: 't' });
const spot = (over: Partial<TrainingSpot> = {}): TrainingSpot => ({
  id: 'x', kind: 'waste', place: 'curb', wet: false, dark: false, inches: 7, pieces: 2, takenAt: 't', by: 'DO', ratings: [rated('DO', A)], files: { plain: 'p' }, ...over,
});

describe('what may be saved', () => {
  it('keeps known fields only and rounds inches to a quarter', () => {
    expect(cleanTrainingDetails({ ...good, point: { lat: 1, lng: 2 } })).toEqual({ ...good, inches: 7.5 });
    expect(cleanTrainingDetails({ ...good, inches: 0.05 })!.inches).toBe(0.25);
  });
  it.each([
    { kind: 'cat' }, { place: undefined }, { place: 'roof' }, { inches: undefined }, { inches: 0 }, { inches: -1 }, { inches: '7' }, { inches: NaN }, { inches: Infinity },
    { inches: RULES.training.maxInches + 1 }, { pieces: 0 }, { pieces: 1.5 }, { pieces: RULES.training.maxPieces + 1 },
  ])('refuses waste with %o', (bad) => { expect(cleanTrainingDetails({ ...good, ...bad })).toBeNull(); });
  it('asks nothing about size for photos without waste, and saves none', () => {
    expect(cleanTrainingDetails({ ...good, kind: 'no_waste' })).toEqual({ kind: 'no_waste', place: 'curb', wet: true, dark: false });
    expect(cleanTrainingDetails({ kind: 'unclear' })).toEqual({ kind: 'unclear', wet: false, dark: false });
    expect(cleanTrainingDetails(null)).toBeNull();
  });
  it('writes initials one way', () => {
    expect(cleanInitials(' do ')).toBe('DO');
    for (const bad of ['', 'D', 'DOMIN', 'D1', '=A', 7, null]) expect(cleanInitials(bad)).toBeNull();
  });
  it('allows "not sure" and nothing unknown', () => {
    expect(cleanAnswer({ size: 'unsure', cleaning: 'hard', x: 1 })).toEqual({ size: 'unsure', cleaning: 'hard' });
    expect(cleanAnswer({ size: 'huge', cleaning: 'hard' })).toBeNull();
    expect(cleanAnswer(undefined)).toBeNull();
  });
});

describe('settling a rating', () => {
  it('needs a second rating that matches', () => {
    expect(settledBy([A], true)).toBeUndefined();
    expect(settledBy([rated('DO', A), rated('MJ', A)], true)).toEqual(A);
    expect(settledBy([A, B], true)).toBeUndefined();
  });
  it('takes one rating when the second rater is switched off', () => {
    expect(settledBy([A], false)).toEqual(A);
    expect(settledBy([], false)).toBeUndefined();
  });
  it('says what is due', () => {
    expect(trainingState(spot())).toBe('second');
    expect(trainingState(spot({ ratings: [rated('DO', A), rated('MJ', B)] }))).toBe('differ');
    expect(trainingState(spot({ answer: A }))).toBe('settled');
    expect(trainingState(spot({ kind: 'no_waste', ratings: [] }))).toBe('settled');
  });
  it('sends nothing that hints at the first answer until the second is in', () => {
    const row = toTrainingRow(spot());
    expect(row).toMatchObject({ state: 'second', by: 'DO', ratings: [], shots: ['plain'] });
    expect(JSON.stringify(row)).not.toMatch(/small|easy|inches|pieces|files/);
    expect(toTrainingRow(spot({ answer: A }))).toMatchObject({ inches: 7, pieces: 2, answer: A });
  });
});

describe('progress', () => {
  const rows: TrainingRow[] = [
    spot({ answer: A, ratings: [rated('DO', A), rated('MJ', A)], dark: true }),
    spot({ answer: B, ratings: [rated('DO', A), rated('MJ', B)], inches: 12 }),
    spot(), // still waiting, so not counted
    spot({ kind: 'no_waste', ratings: [], place: undefined, inches: undefined }),
  ].map(toTrainingRow);
  it('counts settled photos against the plan', () => {
    const g = trainingGoals(rows);
    expect(g.kind.map((x) => x.have)).toEqual([2, 1, 0]);
    expect(g.size).toEqual([{ key: 'small', have: 1, goal: 30 }, { key: 'medium', have: 1, goal: 30 }, { key: 'large', have: 0, goal: 20 }]);
    expect(g.place.find((x) => x.key === 'curb')!.have).toBe(2);
    expect(g.also.map((x) => x.have)).toEqual([1, 1, 0]);
  });
  it('says how often two raters matched', () => {
    expect(raterAgreement(rows)).toEqual({ spots: 2, size: 0.5, cleaning: 1 });
    expect(raterAgreement([])).toBeNull();
  });
});

describe('holding photos back', () => {
  const many = () => {
    const sizes = [...Array(30).fill('small'), ...Array(30).fill('medium'), ...Array(20).fill('large')];
    return [
      ...sizes.map((size, i) => spot({ id: `w${i}`, answer: { size, cleaning: (['easy', 'tricky', 'hard'] as const)[i % 3] } })),
      ...Array.from({ length: 20 }, (_, i) => spot({ id: `o${i}`, kind: i % 2 ? 'no_waste' : 'unclear', ratings: [] })),
    ];
  };
  it('sets aside 50 of 80 spots and 12 of 20 others, spread over the ratings, every time', () => {
    for (let run = 0; run < 200; run++) {
      const spots = many();
      const sets = splitTraining(spots);
      const final = spots.filter((s) => sets.get(s.id) === 'final');
      expect(sets.size).toBe(100);
      expect(final.filter((s) => s.kind === 'waste')).toHaveLength(50);
      expect(final.filter((s) => s.kind !== 'waste')).toHaveLength(12);
      const small = final.filter((s) => s.answer?.size === 'small').length;
      const large = final.filter((s) => s.answer?.size === 'large').length;
      expect(small).toBeGreaterThanOrEqual(18); expect(small).toBeLessThanOrEqual(20);
      expect(large).toBeGreaterThanOrEqual(12); expect(large).toBeLessThanOrEqual(13);
    }
  });
  it('picks differently each time', () => {
    const picks = new Set(Array.from({ length: 10 }, () => [...splitTraining(many())].filter(([, s]) => s === 'final').map(([id]) => id).sort().join()));
    expect(picks.size).toBeGreaterThan(1);
  });
  it('never moves a photo that has a set, and leaves out unsettled ones', () => {
    const sets = splitTraining([spot({ id: 'a', answer: A, set: 'final' }), spot({ id: 'b' }), spot({ id: 'c', answer: A })]);
    expect([...sets.keys()]).toEqual(['c']);
  });
});

it('writes one line for each spot, with file names that match', () => {
  const csv = trainingCsv([toTrainingRow(spot({ answer: A, ratings: [rated('DO', A), rated('MJ', A)], files: { plain: 'p', marker: 'm' }, marker: 'plate' }))]).trim().split('\r\n');
  expect(csv).toHaveLength(2);
  expect(csv[1]).toBe('x,waste,x-plain.jpg,x-marker.jpg,plate,7,2,small,easy,curb,no,no,t,DO,DO,small,easy,MJ,small,easy');
  expect(csv[0].split(',')).toHaveLength(csv[1].split(',').length);
});
