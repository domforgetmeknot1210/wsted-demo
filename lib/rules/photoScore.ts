// How good a photo check is, against the training photos two people rated. It decides nothing: it says whether the check
// reached the score agreed for turning it on.
import type { TrainingRow } from '@/lib/data/types';
import { RULES } from './config';
import { readCheck } from './photoCheck';

export type Rated = Pick<TrainingRow, 'id' | 'kind' | 'answer'>;
export interface Tally { right: number; of: number }
export interface PhotoScore {
  waste: Tally; size: Tally; cleaning: Tally;
  /** What the check said for each size people settled on, to show which way it goes wrong. */
  sizes: Record<string, Record<string, number>>;
  /** Photos the check gave no usable answer for. They count as wrong. */
  missing: string[];
  enough: boolean;
  pass: boolean;
}

/** Whole photos needed, so 9 in 10 of 50 is 45. */
export const needed = (of: number, share: number = RULES.photoCheckPass.share) => Math.ceil(of * share - 1e-9);
const reached = (t: Tally) => t.of > 0 && t.right >= needed(t.of);

/**
 * `answers` holds what the check said for each photo id, in any shape. No answer counts as wrong, and so does "can't
 * tell" on waste people could rate. Photos people called hard to judge, and ratings they couldn't settle, are left out.
 */
export function scorePhotoCheck(rows: Rated[], answers: Record<string, unknown>): PhotoScore {
  const s: PhotoScore = { waste: { right: 0, of: 0 }, size: { right: 0, of: 0 }, cleaning: { right: 0, of: 0 }, sizes: {}, missing: [], enough: false, pass: false };
  const add = (t: Tally, right: boolean) => { t.of += 1; if (right) t.right += 1; };
  for (const r of rows) {
    if (r.kind === 'unclear' || (r.kind === 'waste' && !r.answer)) continue;
    const got = readCheck(Object.hasOwn(answers, r.id) ? answers[r.id] : null);
    if (!got) s.missing.push(r.id);
    add(s.waste, got?.waste === (r.kind === 'waste' ? 'yes' : 'no'));
    if (r.kind !== 'waste' || !r.answer) continue;
    const { size, cleaning } = r.answer;
    if (size !== 'unsure') {
      add(s.size, got?.size === size);
      const said = got?.size ?? 'none';
      s.sizes[size] = { ...s.sizes[size], [said]: (s.sizes[size]?.[said] ?? 0) + 1 };
    }
    if (cleaning !== 'unsure') add(s.cleaning, got?.cleaning === cleaning);
  }
  s.enough = s.size.of >= RULES.photoCheckPass.photos;
  s.pass = s.enough && [s.waste, s.size, s.cleaning].every(reached);
  return s;
}

/** The rated photos from a training download's answers.csv. Throws when it isn't one. */
export function readRatedCsv(csv: string): Rated[] {
  const [head, ...lines] = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).map(cells);
  const at = (name: string) => head?.indexOf(name) ?? -1;
  if (['id', 'kind', 'size', 'cleaning'].some((c) => at(c) < 0)) throw new Error('This isn’t an answers.csv from Training photos: it needs id, kind, size and cleaning.');
  return lines.map((l) => {
    const kind = l[at('kind')] as Rated['kind'];
    const answer = { size: l[at('size')], cleaning: l[at('cleaning')] } as NonNullable<Rated['answer']>;
    return { id: l[at('id')], kind, ...(kind === 'waste' && answer.size && answer.cleaning ? { answer } : {}) };
  });
}

const cells = (line: string): string[] => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] !== undefined ? m[1].replaceAll('""', '"') : m[2]));

const tally = (name: string, t: Tally) => `${name}: ${t.right} of ${t.of} right${t.of ? `, needs ${needed(t.of)}` : ''}`;
export function scoreWords(s: PhotoScore): string {
  const { photos, share } = RULES.photoCheckPass;
  return [
    tally('Waste', s.waste), tally('Size', s.size), tally('Cleaning', s.cleaning),
    ...Object.entries(s.sizes).map(([size, said]) => `  Rated ${size}, the check said: ${Object.entries(said).map(([k, n]) => `${k === 'none' ? 'can’t tell' : k} ${n}`).join(', ')}`),
    ...(s.missing.length ? [`No usable answer, counted as wrong: ${s.missing.join(', ')}`] : []),
    s.pass ? `PASS: at least ${Math.round(share * 100)}% on each.` : s.enough ? `NOT YET: each needs at least ${Math.round(share * 100)}%.` : `NOT ENOUGH PHOTOS: ${s.size.of} with a settled size, needs ${photos}.`,
  ].join('\n');
}
