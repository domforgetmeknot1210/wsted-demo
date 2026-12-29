// Photos the team takes to test the AI photo check: what may be saved, when a rating is settled, how far along the
// collection is, and which photos are held back for the final score. Phones send JSON, so every value is checked here.
import type {
  TagCleaning, TagSize, TrainingAnswer, TrainingDetails, TrainingKind, TrainingMarker, TrainingPlace, TrainingRow, TrainingSet, TrainingSpot,
} from '@/lib/data/types';
import { RULES } from './config';
import { csvCell } from './csv';
import { CLEANINGS, SIZES } from './spots';

const T = RULES.training;
export const TRAINING_KINDS: TrainingKind[] = ['waste', 'no_waste', 'unclear'];
export const TRAINING_PLACES: TrainingPlace[] = ['sidewalk', 'tree_pit', 'curb', 'park', 'private'];
const MARKERS: TrainingMarker[] = ['plate', 'shoe'];

const oneOf = <V extends string>(list: V[], v: unknown): V | undefined => list.find((x) => x === v);

/** Two to four letters, in capitals, so one person is always written the same way. */
export function cleanInitials(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return /^\p{L}{2,4}$/u.test(s) ? s : null;
}

export function cleanAnswer(v: unknown): TrainingAnswer | null {
  const { size, cleaning } = (v ?? {}) as Partial<TrainingAnswer>;
  const s = oneOf<TagSize | 'unsure'>([...SIZES, 'unsure'], size);
  const c = oneOf<TagCleaning | 'unsure'>([...CLEANINGS, 'unsure'], cleaning);
  return s && c ? { size: s, cleaning: c } : null;
}

/** Only known fields and values. Null when something needed is missing: waste has to be measured and placed. */
export function cleanTrainingDetails(v: unknown): TrainingDetails | null {
  const d = (v ?? {}) as Record<string, unknown>;
  const kind = oneOf(TRAINING_KINDS, d.kind);
  if (!kind) return null;
  const place = oneOf(TRAINING_PLACES, d.place);
  const base = { kind, ...(place ? { place } : {}), wet: d.wet === true, dark: d.dark === true };
  if (kind !== 'waste') return base;
  const { inches, pieces } = d;
  if (!place) return null;
  if (typeof inches !== 'number' || !(inches > 0 && inches <= T.maxInches)) return null;
  if (typeof pieces !== 'number' || !Number.isInteger(pieces) || pieces < 1 || pieces > T.maxPieces) return null;
  const marker = oneOf(MARKERS, d.marker);
  return { ...base, inches: Math.round(inches * 4) / 4 || 0.25, pieces, ...(marker ? { marker } : {}) };
}

const same = (a: TrainingAnswer, b: TrainingAnswer) => a.size === b.size && a.cleaning === b.cleaning;

/** The answer two ratings settle on by themselves, or undefined while someone still has to rate or talk it through. */
export function settledBy(ratings: TrainingAnswer[], secondRater: boolean = T.secondRater): TrainingAnswer | undefined {
  const [a, b] = ratings;
  const done = a && (b ? same(a, b) : !secondRater);
  return done ? { size: a.size, cleaning: a.cleaning } : undefined;
}

export function trainingState(s: Pick<TrainingSpot, 'kind' | 'answer' | 'ratings'>): TrainingRow['state'] {
  if (s.kind !== 'waste' || s.answer) return 'settled';
  return s.ratings.length < 2 ? 'second' : 'differ';
}

/** For the list. Nothing that hints at the first answer leaves the server before the second one is in. */
export function toTrainingRow({ files, ...s }: TrainingSpot): TrainingRow {
  const state = trainingState(s);
  const row: TrainingRow = { ...s, state, shots: (['plain', 'marker'] as const).filter((k) => files[k]) };
  if (state === 'second') { row.ratings = []; delete row.inches; delete row.pieces; }
  return row;
}

export interface Goal { label: string; have: number; goal: number }

/** Settled photos against the collection plan. */
export function trainingGoals(rows: TrainingRow[]) {
  const settled = rows.filter((r) => r.state === 'settled');
  const waste = settled.filter((r) => r.kind === 'waste');
  const count = <K extends string>(goals: Record<K, number>, of: (r: TrainingRow) => string | undefined, from = waste) =>
    (Object.keys(goals) as K[]).map((key) => ({ key, have: from.filter((r) => of(r) === key).length, goal: goals[key] }));
  const { from, to, count: near } = T.goals.nearLine;
  return {
    kind: count(T.goals.kind, (r) => r.kind, settled),
    size: count(T.goals.size, (r) => r.answer?.size),
    cleaning: count(T.goals.cleaning, (r) => r.answer?.cleaning),
    place: count(T.goals.place, (r) => r.place),
    also: [
      { key: 'nearLine' as const, have: waste.filter((r) => r.inches! >= from && r.inches! <= to).length, goal: near },
      { key: 'dark' as const, have: waste.filter((r) => r.dark).length, goal: T.goals.dark },
      { key: 'wet' as const, have: waste.filter((r) => r.wet).length, goal: T.goals.wet },
    ],
  };
}

/** How often the first two ratings matched before anyone talked. Null until a spot has two. */
export function raterAgreement(rows: Pick<TrainingRow, 'ratings'>[]): { spots: number; size: number; cleaning: number } | null {
  const pairs = rows.filter((r) => r.ratings.length >= 2).map((r) => r.ratings);
  if (!pairs.length) return null;
  const share = (k: 'size' | 'cleaning') => pairs.filter(([a, b]) => a[k] === b[k]).length / pairs.length;
  return { spots: pairs.length, size: share('size'), cleaning: share('cleaning') };
}

type Splittable = Pick<TrainingSpot, 'id' | 'kind' | 'answer' | 'ratings' | 'set'>;

/**
 * Puts every settled photo that is in neither set into one, at random. Photos are lined up by rating and then picked at
 * even steps, so each size and cleaning rating lands in both sets in about the same share. Photos already split never move.
 */
export function splitTraining(spots: Splittable[], random: () => number = Math.random): Map<string, TrainingSet> {
  const out = new Map<string, TrainingSet>();
  const free = spots.filter((s) => !s.set && trainingState(s) === 'settled');
  for (const [group, share] of [
    [free.filter((s) => s.kind === 'waste'), T.finalShare.waste],
    [free.filter((s) => s.kind !== 'waste'), T.finalShare.other],
  ] as const) {
    const lined = group
      .map((s) => ({ s, rating: `${s.kind}/${s.answer?.size}/${s.answer?.cleaning}`, r: random() }))
      .sort((a, b) => a.rating.localeCompare(b.rating) || a.r - b.r);
    const start = random();
    lined.forEach(({ s }, i) => out.set(s.id, Math.floor((i + 1) * share + start) > Math.floor(i * share + start) ? 'final' : 'tuning'));
  }
  return out;
}

export const trainingFile = (id: string, shot: string) => `${id}-${shot}.jpg`;

/** The answers that go with a download. One line for each spot; file names match the photos beside it. */
export function trainingCsv(rows: TrainingRow[]): string {
  const head = 'id,kind,plain_photo,marker_photo,marker,inches,pieces,size,cleaning,place,wet,dark,taken_at,taken_by,rater_1,size_1,cleaning_1,rater_2,size_2,cleaning_2';
  const yes = (b: boolean) => (b ? 'yes' : 'no');
  return [head, ...rows.map((r) => {
    const [a, b] = r.ratings;
    return [
      r.id, r.kind, trainingFile(r.id, 'plain'), r.shots.includes('marker') ? trainingFile(r.id, 'marker') : '', r.marker, r.inches, r.pieces,
      r.answer?.size, r.answer?.cleaning, r.place, yes(r.wet), yes(r.dark), r.takenAt, r.by, a?.by, a?.size, a?.cleaning, b?.by, b?.size, b?.cleaning,
    ].map(csvCell).join(',');
  })].join('\r\n') + '\r\n';
}
