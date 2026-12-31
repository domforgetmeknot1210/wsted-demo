import { describe, expect, it } from 'vitest';
import {
  cityAddress, cityTime, cleanCityNumber, cleanCityRequest, kindsFor, missingFrom, reportsHere, startingKind, worthSending, writeCityRequest, type CityForm,
} from '@/lib/rules/cityRequest';
import { RULES } from '@/lib/rules/config';
import type { Tag } from '@/lib/data/types';

const NOW = '2026-12-28T20:00:00.000Z';
const spot = (id: string, over: Partial<Tag> = {}): Tag => ({
  id, point: { lat: 40.7181, lng: -73.9571 }, h3: 'x', zoneId: 'north-side', status: 'open', reporterId: 'r', createdAt: '2026-12-28T13:05:00.000Z', duplicateCount: 0, live: true, ...over,
});
const form = (over: Partial<CityForm> = {}): CityForm => ({ seen: 'yes', address: 'Berry St and N 10th St', place: 'sidewalk', kind: 'owner', times: '', ...over });

describe('which request fits', () => {
  it('follows the place, and has none for private property', () => {
    expect([kindsFor('sidewalk'), kindsFor('park'), kindsFor('private'), kindsFor()]).toEqual([['owner', 'walker'], ['park'], [], []]);
  });
  it('starts on dog walkers for a repeat spot, and keeps a choice that still fits', () => {
    expect([startingKind('curb', 1), startingKind('curb', RULES.cityRepeatReports), startingKind('park', 9), startingKind('private', 9)]).toEqual(['owner', 'walker', 'park', undefined]);
    expect([startingKind('curb', 9, 'owner'), startingKind('curb', 1, 'park')]).toEqual(['owner', 'owner']);
  });
});

describe('reports at one place', () => {
  const me = spot('me');
  const near = { lat: 40.71825, lng: -73.9571 }, far = { lat: 40.7190, lng: -73.9571 }; // about 17 m and 100 m
  it('counts this spot and real ones nearby in the last two weeks, oldest first', () => {
    const old = '2026-12-20T13:00:00.000Z';
    const all = [me, spot('a', { point: near, createdAt: old, status: 'cleaned', duplicateCount: 5 }), spot('b', { point: far }), spot('c', { createdAt: '2026-12-13T13:00:00.000Z' }), spot('d', { status: 'rejected' }), spot('e', { test: true })];
    expect(reportsHere(me, all, NOW)).toEqual([old, me.createdAt]);
  });
  it('compares a test with tests only', () => {
    const test = spot('t', { test: true });
    expect(reportsHere(test, [me, test], NOW)).toHaveLength(1);
  });
});

it('says whether a spot is worth sending', () => {
  expect(worthSending({ size: 'small', cleaning: 'easy' }, 2)).toMatchObject({ yes: false });
  expect(worthSending({ size: 'medium', cleaning: 'easy' }, 1)).toMatchObject({ yes: false });
  expect(worthSending({ size: 'small', cleaning: 'easy' }, 3)).toEqual({ yes: true, why: '3 reports here in 14 days, so it keeps happening.' });
  for (const r of [{ size: 'large', cleaning: 'easy' }, { size: 'small', cleaning: 'tricky' }, { size: 'small', cleaning: 'hard' }] as const) expect(worthSending(r, 1).yes).toBe(true);
  expect(worthSending({ size: 'small' }, 1)).toEqual({ yes: false, why: 'Nobody has rated this one yet.' });
});
it('never suggests 311 at a building we clean, however bad or frequent, because its owner could be fined', () => {
  for (const reports of [1, 9]) expect(worthSending({ size: 'large', cleaning: 'hard', buildingId: 'b1' }, reports)).toMatchObject({ yes: false, why: expect.stringContaining('fined') });
});

describe('the write-up', () => {
  it('names the first thing that is missing', () => {
    expect(missingFrom(form({ seen: undefined }))).toBe('seen');
    expect(missingFrom(form({ seen: 'no' }))).toBe('seen');
    expect(missingFrom(form({ address: '  ' }))).toBe('address');
    expect(missingFrom(form({ place: undefined }))).toBe('place');
    expect(missingFrom(form({ place: 'park' }))).toBe('place'); // a type that doesn't fit the place
    expect(missingFrom(form({ kind: 'walker' }))).toBe('times');
    expect(missingFrom(form())).toBeNull();
    expect(writeCityRequest(spot('a'), 1, form({ place: 'private', kind: undefined }), NOW)).toBeNull();
  });
  it('for waste that was not picked up', () => {
    expect(writeCityRequest(spot('a', { size: 'medium', cleaning: 'tricky' }), 1, form(), NOW)).toBe(
      'Dog waste on the sidewalk, not picked up.\n\nLocation: Berry St and N 10th St, Brooklyn\nA medium amount. It needs a scraper or water.\nFirst reported Mon, Dec 28, 8:05 AM.\nStill there when we looked on Dec 28.');
  });
  it('for a place dog walkers leave it often', () => {
    expect(writeCityRequest(spot('a', { size: 'small', cleaning: 'easy' }), 4, form({ kind: 'walker', times: 'Mon 8 AM;\nWed 7:30 AM' }), NOW)).toBe(
      'Dog walkers often don’t pick up after their dogs on the sidewalk here.\n\nLocation: Berry St and N 10th St, Brooklyn\nReported 4 times in the last 14 days.\nReported at: Mon 8 AM; Wed 7:30 AM\nLatest: A small amount.\n\nPlease watch this location around these times.');
  });
  it('leaves the amount out for a spot nobody rated', () => {
    const text = writeCityRequest(spot('a'), 1, form({ place: 'park', kind: 'park' }), NOW)!;
    expect(text).toContain('in a park'); expect(text).not.toMatch(/undefined|amount|\n\n\n/);
  });
  it('uses New York days: just after midnight UTC is still the evening before', () => {
    expect(cityTime('2026-12-29T00:30:00.000Z')).toBe('Mon, Dec 28, 7:30 PM');
    expect(writeCityRequest(spot('a'), 1, form(), '2026-12-29T00:30:00.000Z')).toContain('looked on Dec 28.');
  });
  it.each(['Kent Ave', 'Kent Ave.', ' Kent  Ave, Brooklyn', 'Kent Ave, Brooklyn, NY 11249', 'Kent Ave\nBrooklyn NY'])('ends %j in Brooklyn once', (a) => expect(cityAddress(a)).toBe('Kent Ave, Brooklyn'));
});

describe('the 311 number', () => {
  it.each([['311-12345678'], ['12345678'], [' 311 1234 5678 '], ['31112345678']])('reads %j', (n) => expect(cleanCityNumber(n)).toBe('311-12345678'));
  it.each([['311-1234567'], ['311-123456789'], ['abc'], [''], [undefined], [31112345678]])('refuses %j', (n) => expect(cleanCityNumber(n)).toBeNull());
  it('keeps only the type and the number', () => {
    expect(cleanCityRequest({ kind: 'owner', number: '12345678', address: 'x', sentBy: 'me' })).toEqual({ kind: 'owner', number: '311-12345678' });
    expect(cleanCityRequest({ kind: 'owner', number: '' })).toEqual({ kind: 'owner' });
    for (const bad of [null, {}, { kind: 'toString' }, { kind: 'owner', number: '12' }]) expect(cleanCityRequest(bad)).toBeNull();
  });
});
