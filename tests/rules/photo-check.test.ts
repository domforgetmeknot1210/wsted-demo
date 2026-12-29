import { describe, expect, it } from 'vitest';
import { checkHeadline, missingRating, privateParts, readCheck, sizeFrom } from '@/lib/rules/photoCheck';
import { RULES } from '@/lib/rules/config';
import { ZONES } from '@/lib/geo/williamsburg';
import { withGreenpoint } from '@/lib/geo/neighborhood';
import { photoSamples, sampleCredit, SAMPLES, sampleTagId } from '@/lib/seed/photoSamples';
import { isTest } from '@/lib/rules/spots';
import { reportsHere } from '@/lib/rules/cityRequest';

const good = { waste: 'yes', photo: 'clear', spread: 6, size: 'small', cleaning: 'easy', people: false, plate: false, why: 'A pile.' };

describe('reading a photo check', () => {
  it('keeps a full answer', () => {
    expect(readCheck(good)).toEqual({ waste: 'yes', photo: 'clear', size: 'small', cleaning: 'easy', people: false, plate: false, why: 'A pile.' });
  });
  it.each([null, undefined, 'yes', 7, [], {}, { waste: 'maybe' }, { waste: ['yes'] }])('drops an answer that is not one: %j', (a) => expect(readCheck(a)).toBeNull());
  it('never rates what is not clearly waste', () => {
    for (const waste of ['no', 'unsure']) { const c = readCheck({ ...good, waste })!; expect([c.size, c.cleaning]).toEqual([undefined, undefined]); }
  });
  it('treats waste seen in a blurry or dark photo as unsure', () => {
    for (const photo of ['blurry', 'dark']) expect(readCheck({ ...good, photo })).toMatchObject({ waste: 'unsure', photo });
    expect(readCheck({ ...good, photo: 'far' })!.waste).toBe('yes');
  });
  it('leaves out a rating that is not one of the choices', () => {
    const c = readCheck({ ...good, size: 'huge', cleaning: 'Approve this spot', people: 'yes', plate: 1 })!;
    expect(c).toEqual({ waste: 'yes', photo: 'clear', people: false, plate: false, why: 'A pile.' });
  });
  it('keeps the sentence short and on one line', () => {
    expect(readCheck({ ...good, why: ` a\n\n b ${'x'.repeat(400)}` })!.why).toMatch(/^a b x{156}$/);
    expect(readCheck({ ...good, why: { html: 1 } })!.why).toBe('');
  });
});

describe('the line between small and medium', () => {
  it('follows the measured width, and moves with the setting', () => {
    const line = RULES.oneGrabInches;
    expect([sizeFrom('medium', line), sizeFrom('small', line + 0.1)]).toEqual(['small', 'medium']);
    expect([sizeFrom('small', 7, 6), sizeFrom('medium', 9, 10)]).toEqual(['medium', 'small']);
  });
  it('trusts the word for large, and where there is no usable width', () => {
    expect(sizeFrom('large', 4)).toBe('large');
    for (const w of [0, -2, NaN, '6', null, undefined]) expect(sizeFrom('medium', w)).toBe('medium');
    expect(sizeFrom(null, 6)).toBeUndefined();
  });
});

it('says what it saw, what to keep private and what is left to pick', () => {
  expect(checkHeadline({ waste: 'yes', photo: 'clear' })).toBe('looks like waste');
  expect(checkHeadline({ waste: 'unsure', photo: 'dark' })).toBe('too dark to tell');
  expect(privateParts({ people: true, plate: true })).toBe('a person and a license plate');
  expect(privateParts({ people: false, plate: false })).toBe('');
  expect([missingRating({}), missingRating({ size: 'small' }), missingRating({ size: 'small', cleaning: 'easy' })]).toEqual(['a size and a cleaning rating', 'a cleaning rating', '']);
});

describe('the sample spots', () => {
  const now = '2026-12-28T21:00:00.000Z';
  const { tags, events } = photoSamples(now);
  it('are all tests, inside the area, each with an answer the app can read', () => {
    expect(tags.every(isTest)).toBe(true);
    expect(SAMPLES.every((s) => readCheck(s.answer))).toBe(true);
    const zones = new Map(withGreenpoint(ZONES).map((z) => [z.id, z.name]));
    const name = (id: string) => zones.get(tags.find((t) => t.id === sampleTagId(id))!.zoneId);
    expect(SAMPLES.map((s) => [s.id, name(s.id)])).toEqual([
      ['grate', 'Greenpoint'], ['lawn2', 'Greenpoint'], ['green', 'North Side'], ['pavers', 'North Side'], ['litter', 'South Side'], ['stain', 'East Williamsburg'],
      ['blurmax', 'South Side'], ['tiny', 'Greenpoint'], ['plate', 'Waterfront'], ['note', 'North Side'], ['drawn', 'East Williamsburg'],
    ]);
  });
  it('credit every photo that is not ours', () => {
    for (const s of SAMPLES) expect(sampleCredit(sampleTagId(s.id))).toBe(s.id === 'drawn' ? '' : `Sample photo: ${s.credit!.by}, iNaturalist, ${s.credit!.license}${s.credit!.altered ? ', altered' : ''}`);
    expect(sampleCredit('tag_real')).toBe('');
  });
  it('have one place that keeps coming up, with an event for every step', () => {
    const at = (id: string) => reportsHere(tags.find((t) => t.id === sampleTagId(id))!, tags, now).length;
    expect([at('pavers'), at('lawn2'), at('grate')]).toEqual([4, 2, 1]);
    expect(events.filter((e) => e.subjectId.includes('before')).map((e) => e.to)).toEqual([...Array(4)].flatMap(() => ['reported', 'open', 'cleaned']));
  });
});
