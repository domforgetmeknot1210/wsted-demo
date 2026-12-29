import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { TrainingRow } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { needed, readRatedCsv, scorePhotoCheck, type Rated } from '@/lib/rules/photoScore';
import { trainingCsv } from '@/lib/rules/training';

const waste = (id: string, size: 'small' | 'medium' | 'unsure' = 'small', cleaning: 'easy' | 'tricky' | 'unsure' = 'easy'): Rated => ({ id, kind: 'waste', answer: { size, cleaning } });
const says = (size: string, cleaning = 'easy') => ({ waste: 'yes', photo: 'clear', size, cleaning });
const N = RULES.photoCheckPass.photos;

it('counts waste, size and cleaning apart, and shows which way sizes go wrong', () => {
  const s = scorePhotoCheck([waste('a'), waste('b'), waste('c', 'medium', 'tricky'), { id: 'd', kind: 'no_waste' }],
    { a: says('small'), b: says('medium'), c: says('medium'), d: { waste: 'no' } });
  expect([s.waste, s.size, s.cleaning]).toEqual([{ right: 4, of: 4 }, { right: 2, of: 3 }, { right: 2, of: 3 }]);
  expect(s.sizes).toEqual({ small: { small: 1, medium: 1 }, medium: { medium: 1 } });
});
it('counts no answer and "can’t tell" as wrong', () => {
  const s = scorePhotoCheck([waste('a'), waste('b'), waste('toString')], { b: { waste: 'unsure' } });
  expect([s.missing, s.waste, s.size]).toEqual([['a', 'toString'], { right: 0, of: 3 }, { right: 0, of: 3 }]);
});
it('leaves out what people could not judge or settle', () => {
  const s = scorePhotoCheck([{ id: 'a', kind: 'unclear' }, { id: 'b', kind: 'waste' }, waste('c', 'unsure', 'unsure')], { c: says('small') });
  expect([s.waste.of, s.size.of, s.cleaning.of]).toEqual([1, 0, 0]);
});
it('passes only at the agreed score, on enough photos', () => {
  const rows = Array.from({ length: N }, (_, i) => waste(`p${i}`));
  const wrong = N - needed(N);
  const answers = (bad: number) => Object.fromEntries(rows.map((r, i) => [r.id, says(i < bad ? 'medium' : 'small')]));
  expect(scorePhotoCheck(rows, answers(wrong)).pass).toBe(true);
  expect(scorePhotoCheck(rows, answers(wrong + 1)).pass).toBe(false);
  expect(scorePhotoCheck(rows.slice(1), answers(0))).toMatchObject({ enough: false, pass: false });
  expect([needed(50), needed(10), needed(45)]).toEqual([45, 9, 41]);
});

it('reads the ratings from a real training download', () => {
  const csv = trainingCsv([
    { id: 'a', kind: 'waste', place: 'curb', wet: false, dark: false, inches: 4, pieces: 1, by: 'AB', takenAt: '2027-01-02T10:00:00Z', ratings: [], shots: ['plain'], state: 'settled', answer: { size: 'small', cleaning: 'easy' } },
    { id: 'b', kind: 'no_waste', wet: false, dark: false, by: 'AB', takenAt: '2027-01-02T10:00:00Z', ratings: [], shots: ['plain'], state: 'settled' },
  ] as TrainingRow[]);
  expect(readRatedCsv(csv)).toEqual([{ id: 'a', kind: 'waste', answer: { size: 'small', cleaning: 'easy' } }, { id: 'b', kind: 'no_waste' }]);
  expect(() => readRatedCsv('name,age\nx,1')).toThrow(/answers\.csv/);
});
it('runs from the command line, and only passes a check that is good enough', () => {
  const dir = mkdtempSync(join(tmpdir(), 'score-'));
  const [csv, json] = [join(dir, 'answers.csv'), join(dir, 'checks.json')];
  const run = () => spawnSync(process.execPath, ['scripts/score-photo-check.mjs', csv, json], { encoding: 'utf8' });
  writeFileSync(csv, `id,kind,size,cleaning\n${Array.from({ length: N }, (_, i) => `p${i},waste,small,easy`).join('\n')}\n`);
  writeFileSync(json, JSON.stringify(Object.fromEntries(Array.from({ length: N }, (_, i) => [`p${i}`, says('small')]))));
  expect(run()).toMatchObject({ status: 0, stdout: expect.stringContaining('PASS') });
  writeFileSync(json, '{}');
  expect(run()).toMatchObject({ status: 1, stdout: expect.stringContaining('NOT YET') });
  writeFileSync(json, '[]');
  expect(run().status).toBe(2);
});
