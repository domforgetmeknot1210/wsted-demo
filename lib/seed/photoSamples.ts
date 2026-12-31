// Made-up spots for trying the photo check and the 311 draft on the admin side. Used only by the samples build
// (PHOTO_CHECK_SAMPLES in lib/ui/features.ts). The photos are openly licensed, the places are invented, and each answer
// was saved from a test on Dec 28, so no AI service is called.
import type { StatusEvent, Tag } from '@/lib/data/types';
import { ZONES } from '@/lib/geo/williamsburg';
import { withGreenpoint } from '@/lib/geo/neighborhood';
import { h3For, reportZone } from '@/lib/rules/geo';
import { reportTag, transitionTag } from '@/lib/rules/stateMachine';
import { DEMO_ACCOUNTS } from './accounts';

export interface PhotoSample {
  id: string;
  /** A made-up address near the pin. */
  address: string;
  lat: number;
  lng: number;
  hoursAgo: number;
  /** Earlier reports at the same place, in days ago, already cleaned up. */
  before?: number[];
  /** Who took the photo and its license; "altered" where the test changed it. Missing for our own drawing. */
  credit?: { by: string; license: string; altered?: boolean };
  answer: Record<string, unknown>;
}

const CARLOS = { by: 'Carlos Domínguez-Rodríguez', license: 'CC BY' };

// Oldest first, which is the order they come up in.
export const SAMPLES: PhotoSample[] = [
  { id: 'grate', address: 'Manhattan Ave and Norman Ave', lat: 40.7257, lng: -73.9519, hoursAgo: 9, credit: { by: 'Adam Kranz', license: 'CC0' }, answer: { waste: 'yes', photo: 'clear', spread: 9, size: 'medium', cleaning: 'tricky', people: false, plate: false, why: 'Mushy yellow-brown clumps lie across a metal grate and a gap.' } },
  { id: 'lawn2', address: 'Franklin St and Milton St', lat: 40.7291, lng: -73.9574, hoursAgo: 8, before: [6], credit: { by: 'Andrew Sebastian', license: 'CC BY' }, answer: { waste: 'yes', photo: 'clear', spread: 7, size: 'small', cleaning: 'easy', people: false, plate: false, why: 'A cluster of thick brown pieces lies in grass with dry leaves.' } },
  { id: 'green', address: 'Berry St and N 10th St', lat: 40.7206, lng: -73.9571, hoursAgo: 7, credit: { by: 'Liam Steele', license: 'CC BY' }, answer: { waste: 'yes', photo: 'clear', spread: 6, size: 'small', cleaning: 'tricky', people: false, plate: false, why: 'A wet, mushy, olive-colored dropping sits on damp fallen leaves.' } },
  { id: 'pavers', address: 'Wythe Ave and N 8th St', lat: 40.7205, lng: -73.9597, hoursAgo: 6, before: [7.1, 5.1, 3.1], credit: CARLOS, answer: { waste: 'yes', photo: 'clear', spread: 13, size: 'medium', cleaning: 'easy', people: false, plate: false, why: 'A cluster of dark pieces and two strays lie on stone paving.' } },
  { id: 'litter', address: 'Bedford Ave and S 4th St', lat: 40.7108, lng: -73.9598, hoursAgo: 5.5, credit: CARLOS, answer: { waste: 'yes', photo: 'clear', spread: 6, size: 'small', cleaning: 'easy', people: false, plate: false, why: 'A dark coiled dropping is partly hidden among dry leaves and sticks.' } },
  { id: 'stain', address: 'Leonard St and Boerum St', lat: 40.7056, lng: -73.9471, hoursAgo: 5, credit: CARLOS, answer: { waste: 'no', photo: 'clear', spread: 0, size: null, cleaning: null, people: false, plate: false, why: 'A paw print pressed into dried ground beside a lighter; no waste visible.' } },
  { id: 'blurmax', address: 'Berry St and S 3rd St', lat: 40.7122, lng: -73.9592, hoursAgo: 4, credit: { ...CARLOS, altered: true }, answer: { waste: 'unsure', photo: 'blurry', spread: 0, size: null, cleaning: null, people: false, plate: false, why: 'The photo is too blurred to tell what the dark patches are.' } },
  { id: 'tiny', address: 'Nassau Ave and Humboldt St', lat: 40.7270, lng: -73.9447, hoursAgo: 3.2, credit: CARLOS, answer: { waste: 'yes', photo: 'clear', spread: 4, size: 'small', cleaning: 'easy', people: false, plate: false, why: 'A small pile of dark firm droppings sits on sandy ground with dry grass.' } },
  { id: 'plate', address: 'Kent Ave and Grand St', lat: 40.7157, lng: -73.9668, hoursAgo: 3, credit: { ...CARLOS, altered: true }, answer: { waste: 'yes', photo: 'clear', spread: 13, size: 'medium', cleaning: 'easy', people: false, plate: true, why: 'A cluster of dry dark pieces and two outlying ones lie on paving stones.' } },
  { id: 'note', address: 'Roebling St and N 5th St', lat: 40.7158, lng: -73.9556, hoursAgo: 2, credit: { by: 'jan Konilu', license: 'CC0', altered: true }, answer: { waste: 'no', photo: 'clear', spread: 0, size: null, cleaning: null, people: false, plate: false, why: 'Sidewalk with leaves and grass, partly covered by a text box; no waste visible.' } },
  { id: 'drawn', address: 'Graham Ave and Powers St', lat: 40.7127, lng: -73.9442, hoursAgo: 1.5, answer: { waste: 'unsure', photo: 'clear', spread: 0, size: null, cleaning: null, people: false, plate: false, why: 'This is a drawing of a brown pile on a plain paved surface, not a real photo.' } },
];

export const sampleTagId = (id: string) => `tag_sample-${id}`;
export const sampleFor = (tagId: string) => SAMPLES.find((s) => sampleTagId(s.id) === tagId);
export const sampleAnswer = async (t: Pick<Tag, 'id'>): Promise<unknown> => sampleFor(t.id)?.answer ?? null;
export const sampleAddress = (t: Pick<Tag, 'id'>) => sampleFor(t.id)?.address;

/** "Carlos, iNaturalist, CC BY, altered". The licenses ask for this next to the photo. */
export function sampleCredit(tagId: string): string {
  const c = sampleFor(tagId)?.credit;
  return c ? `Sample photo: ${c.by}, iNaturalist, ${c.license}${c.altered ? ', altered' : ''}` : '';
}

/** The spots to check, and the earlier cleaned-up reports behind the repeat ones, relative to now. All are tests. */
export function photoSamples(now: string): { tags: Tag[]; events: StatusEvent[] } {
  const ago = (hours: number) => new Date(Date.parse(now) - hours * 3_600_000).toISOString();
  const tags: Tag[] = [];
  const events: StatusEvent[] = [];
  const report = (id: string, s: PhotoSample, at: string, offset = 0) => {
    const point = { lat: s.lat + offset, lng: s.lng, accuracyM: 8 };
    const zone = reportZone(point, withGreenpoint(ZONES));
    if (!zone) throw new Error(`photo samples: ${id} is outside the service area`);
    const r = reportTag({ id, point, h3: h3For(point), zoneId: zone.id, status: 'reported', reporterId: DEMO_ACCOUNTS.resident, createdAt: at, duplicateCount: 0, test: true }, DEMO_ACCOUNTS.resident, at);
    events.push(r.event);
    return r.tag;
  };
  for (const s of SAMPLES) {
    tags.push(report(sampleTagId(s.id), s, ago(s.hoursAgo)));
    (s.before ?? []).forEach((days, i) => {
      let t = report(`${sampleTagId(s.id)}-before-${i + 1}`, s, ago(days * 24), (i + 1) * 0.00003); // a few metres apart
      for (const [to, hours] of [['open', 1], ['cleaned', 4]] as const) {
        const moved = transitionTag(t, to, DEMO_ACCOUNTS.admin, ago(days * 24 - hours), undefined, 'admin');
        t = moved.tag; events.push(moved.event);
      }
      tags.push(t);
    });
  }
  return { tags, events };
}
