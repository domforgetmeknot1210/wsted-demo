// A 311 request for one spot: whether it is worth sending, which type fits, and the words. An admin files it by hand.
// Nothing here contacts the city, and nothing a photo check wrote goes into the words.
import type { CityRequest, CityRequestKind, Tag, TagCleaning, TagRating, TagSize } from '@/lib/data/types';
import { RULES } from './config';
import { distanceM } from './geo';
import { isTest } from './spots';

export type Place = 'sidewalk' | 'tree_pit' | 'curb' | 'park' | 'private';
export const PLACES: { value: Place; label: string }[] = [
  { value: 'sidewalk', label: 'Sidewalk' }, { value: 'tree_pit', label: 'Tree pit' }, { value: 'curb', label: 'Curb' },
  { value: 'park', label: 'Park' }, { value: 'private', label: 'Private property' },
];

export const CITY_KINDS: Record<CityRequestKind, { label: string; note: string }> = {
  owner: { label: 'Waste that wasn’t picked up', note: 'For one-off waste. The city holds the building owner responsible, so they could be fined.' },
  walker: { label: 'Dog walkers don’t pick up here', note: 'For repeat spots. 311 also asks for your contact details.' },
  park: { label: 'Waste in a park', note: 'Asks for it to be cleaned up.' },
};

/** The place decides the type, and an admin picks the place. 311 needs the owner's name for private property, so there is none. */
export const kindsFor = (place?: Place): CityRequestKind[] =>
  !place || place === 'private' ? [] : place === 'park' ? ['park'] : ['owner', 'walker'];

export const isRepeat = (reports: number) => reports >= RULES.cityRepeatReports;

/** The type to start on: the last one picked if it still fits, else by how often this place comes up. */
export function startingKind(place: Place, reports: number, picked?: CityRequestKind): CityRequestKind | undefined {
  const fits = kindsFor(place);
  if (picked && fits.includes(picked)) return picked;
  return fits.length > 1 ? (isRepeat(reports) ? 'walker' : 'owner') : fits[0];
}

/**
 * When a place was reported in the last two weeks, oldest first, this spot included. A report counts once however many
 * neighbors confirmed it. Rejected ones don't count, and tests and real spots never count towards each other.
 */
export function reportsHere(spot: Tag, tags: Tag[], now: string): string[] {
  const from = Date.parse(now) - RULES.cityRepeatDays * 864e5;
  return tags
    .filter((t) => t.id === spot.id || (t.status !== 'rejected' && isTest(t) === isTest(spot)
      && Date.parse(t.createdAt) >= from && distanceM(t.point, spot.point) <= RULES.cityRepeatRadiusM))
    .map((t) => t.createdAt).sort();
}

/** Whether a spot is worth a 311 request, from what the admin confirmed, and why in one sentence. */
export function worthSending(rating: Partial<TagRating> & Pick<Tag, 'buildingId'>, reports: number): { yes: boolean; why: string } {
  // The city can fine an owner for waste outside their building, even one who hired us to clean it.
  if (rating.buildingId) return { yes: false, why: 'This is at a building we clean. A 311 request could get its owner fined.' };
  if (isRepeat(reports)) return { yes: true, why: `${reports} reports here in ${RULES.cityRepeatDays} days, so it keeps happening.` };
  if (rating.size === 'large' || rating.cleaning === 'tricky' || rating.cleaning === 'hard') return { yes: true, why: 'It needs more than a bag, so a passer-by is unlikely to clear it.' };
  if (!rating.size || !rating.cleaning) return { yes: false, why: 'Nobody has rated this one yet.' };
  return { yes: false, why: 'One bag would clear it, so it can wait.' };
}

const dateParts = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: RULES.timeZone, ...opts }).format(new Date(iso)).replace(/\u202f/g, ' ');
/** "Mon, Dec 21, 8:05 AM", in New York time. */
export const cityTime = (iso: string) => dateParts(iso, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const cityDay = (iso: string) => dateParts(iso, { month: 'short', day: 'numeric' });

export interface CityForm {
  /** Did the admin just see that it is still there? */
  seen?: 'yes' | 'no';
  address: string;
  place?: Place;
  kind?: CityRequestKind;
  /** Days and times, for a repeat spot. */
  times: string;
}

/** The first thing still missing, or null when the request can be written. */
export function missingFrom(f: CityForm): 'seen' | 'address' | 'place' | 'times' | null {
  if (f.seen !== 'yes') return 'seen';
  if (!f.address.trim()) return 'address';
  if (!f.place || !f.kind || !kindsFor(f.place).includes(f.kind)) return 'place';
  if (f.kind === 'walker' && !f.times.trim()) return 'times';
  return null;
}

const WHERE: Record<Exclude<Place, 'private'>, string> = { sidewalk: 'on the sidewalk', tree_pit: 'in a tree pit', curb: 'at the curb', park: 'in a park' };
const AMOUNT: Record<TagSize, string> = { small: 'A small amount.', medium: 'A medium amount.', large: 'A large amount.' };
const LEFT: Record<TagCleaning, string> = { easy: '', tricky: 'It needs a scraper or water.', hard: 'It is spread too widely for one person to clear.' };

const line = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Ends in ", Brooklyn" once, however it was typed. */
export const cityAddress = (typed: string) => `${line(typed).replace(/[\s.,]+$/, '').replace(/,?\s*brooklyn(,?\s*(ny|new york))?(\s+\d{5})?$/i, '')}, Brooklyn`;

/** The write-up: fixed sentences, filled only from what the admin confirmed. Null while something is missing. */
export function writeCityRequest(spot: Pick<Tag, 'createdAt' | 'size' | 'cleaning'>, reports: number, f: CityForm, now: string): string | null {
  if (missingFrom(f) || !f.place || f.place === 'private') return null;
  const about = [spot.size && AMOUNT[spot.size], spot.cleaning && LEFT[spot.cleaning]].filter(Boolean).join(' ');
  const where = `Location: ${cityAddress(f.address)}`;
  const lines = f.kind === 'walker'
    ? [
      `Dog walkers often don’t pick up after their dogs ${WHERE[f.place]} here.`, '', where,
      `Reported ${reports} time${reports === 1 ? '' : 's'} in the last ${RULES.cityRepeatDays} days.`, `Reported at: ${line(f.times)}`,
      about && `Latest: ${about}`, '', 'Please watch this location around these times.',
    ]
    : [
      `Dog waste ${WHERE[f.place]}, not picked up.`, '', where, about,
      `First reported ${cityTime(spot.createdAt)}.`, `Still there when we looked on ${cityDay(now)}.`,
    ];
  return lines.filter((l, i) => l || (l === '' && lines[i - 1] !== '')).join('\n');
}

/** "311-12345678" however it was typed, or null when it isn't one. */
export function cleanCityNumber(typed: unknown): string | null {
  const m = typeof typed === 'string' ? typed.replace(/\s/g, '').match(/^(?:311-?)?(\d{8})$/) : null;
  return m ? `311-${m[1]}` : null;
}

/** What gets saved once an admin says they filed it: the type and the number, never the words or the address. */
export function cleanCityRequest(input: unknown): Pick<CityRequest, 'kind' | 'number'> | null {
  const { kind, number } = (input ?? {}) as Record<string, unknown>;
  if (typeof kind !== 'string' || !Object.hasOwn(CITY_KINDS, kind)) return null;
  if (number === undefined || number === null || number === '') return { kind: kind as CityRequestKind };
  const clean = cleanCityNumber(number);
  return clean ? { kind: kind as CityRequestKind, number: clean } : null;
}
