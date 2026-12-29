// The crew: codes, chalk numbers and the order of the Clean list (pure). A crew member has a name and a code of their
// own, so the record shows who did what.
import type { ChalkNumbers, CrewRecord, Point } from '@/lib/data/types';
import { RULES } from './config';
import { distanceM } from './geo';

/** No 0, O, 1, I or L: they look alike when read off a screen. */
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 12;

/** A code nobody can guess, such as "K7QM-2XPD-9RTA". */
export function newCrewCode(): string {
  let code = '';
  // Values past the last full set of letters are skipped, so every letter is equally likely.
  while (code.length < CODE_LENGTH) for (const b of crypto.getRandomValues(new Uint8Array(CODE_LENGTH))) if (b < 256 - (256 % LETTERS.length) && code.length < CODE_LENGTH) code += LETTERS[b % LETTERS.length];
  return code.match(/.{4}/g)!.join('-');
}

/** What was typed, without the dashes, spaces and small letters people add. Null when it can't be a code. */
export function cleanCrewCode(typed: unknown): string | null {
  if (typeof typed !== 'string') return null;
  const code = typed.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : null;
}

/** Only this is stored. The code is long and random, so a plain hash can't be worked backwards. */
export async function hashCrewCode(code: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`wsted-crew:${code}`)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function crewByCode(list: CrewRecord[], typed: unknown): Promise<CrewRecord | undefined> {
  const code = cleanCrewCode(typed);
  if (!code) return undefined;
  const hash = await hashCrewCode(code);
  return list.find((c) => c.codeHash === hash);
}

export function cleanCrewName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const name = v.replace(/\s+/g, ' ').trim();
  return name && name.length <= RULES.crewNameMaxLength ? name : null;
}

/**
 * The number this crew member chalks next. It is theirs until they use it, so two people logging at once never chalk the
 * same one. Numbers keep counting up, so an old, faded mark is not mistaken for a new one. `onStreet`: numbers on spots
 * not cleaned yet.
 */
export function holdNumber(row: ChalkNumbers | undefined, crewId: string, onStreet: number[]): { number: number; row: ChalkNumbers } {
  const { next, held }: Pick<ChalkNumbers, 'next' | 'held'> = row ?? { next: 1, held: {} };
  const used = new Set(onStreet);
  const mine = held[crewId];
  if (mine !== undefined && !used.has(mine)) return { number: mine, row: { id: 'numbers', next, held } };
  for (const [id, n] of Object.entries(held)) if (id !== crewId) used.add(n);
  const after = (n: number) => (n >= RULES.maxSpotNumber ? 1 : n + 1);
  let number = next;
  while (used.has(number)) number = after(number);
  return { number, row: { id: 'numbers', next: after(number), held: { ...held, [crewId]: number } } };
}

export function nearestFirst<T extends { point: Point; createdAt: string }>(spots: T[], here: Point | null | undefined): T[] {
  return [...spots].sort((a, b) => (here ? distanceM(here, a.point) - distanceM(here, b.point) : 0) || a.createdAt.localeCompare(b.createdAt));
}
