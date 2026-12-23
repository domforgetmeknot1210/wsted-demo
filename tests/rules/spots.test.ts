// The waste card's levels, what counts as a test, and how each spot is drawn.
import { describe, expect, it } from 'vitest';
import { cleanRating, countWaste, isTest, wasteLevel } from '@/lib/rules/spots';
import { MARK_RADIUS, spotMark } from '@/lib/ui/spots';
import { ratingWords } from '@/lib/ui/status';
import { isTestBuild } from '@/lib/server/hosted';

const HERE = { lat: 40.7181, lng: -73.9571 };
const north = (m: number) => ({ lat: HERE.lat + m / 111_320, lng: HERE.lng });
const spot = (over = {}) => ({ point: HERE, status: 'open' as const, ...over });

describe('waste levels', () => {
  it.each([[0, 0], [1, 1], [3, 1], [4, 2], [9, 2], [10, 3], [60, 3]])('%i spots is level %i', (n, level) => expect(wasteLevel(n)).toBe(level));
  it('counts what is within a 5-minute walk, and never a cleaned spot or a test', () => {
    const tags = [spot(), spot({ point: north(390) }), spot({ point: north(410) }), spot({ status: 'cleaned' }), spot({ test: true }), spot({ status: 'overdue' })];
    expect(countWaste(tags, { here: HERE })).toBe(3);
  });
  it('counts the part of the map on screen when there is no location', () => {
    const view = { north: HERE.lat + 0.001, south: HERE.lat - 0.001, east: HERE.lng + 0.001, west: HERE.lng - 0.001 };
    expect(countWaste([spot(), spot({ point: north(200) }), spot({ test: true })], { view })).toBe(1);
  });
});

describe('tests and ratings', () => {
  it('takes samples for tests and phone spots for real, unless an admin or a preview says otherwise', () => {
    expect([isTest({}), isTest({ live: true }), isTest({ live: true, test: true }), isTest({ live: true, test: false }), isTest({ test: false })]).toEqual([true, false, true, false, false]);
  });
  it('treats previews as test builds, never the live app', () => {
    expect([isTestBuild('preview'), isTestBuild('development'), isTestBuild('production'), isTestBuild(undefined)]).toEqual([true, true, false, false]);
  });
  it('drops a rating that is not one of the choices', () => {
    expect(cleanRating({ size: 'medium', cleaning: 'hard', extra: 1 })).toEqual({ size: 'medium', cleaning: 'hard' });
    for (const bad of [undefined, null, 'x', {}, { size: 'huge', cleaning: 'easy' }, { size: 'small' }]) expect(cleanRating(bad)).toBeNull();
  });
  it('puts the ratings in words, and says nothing for a spot nobody rated', () => {
    expect(ratingWords({ size: 'large', cleaning: 'hard' })).toBe('Large, hard to clean');
    expect(ratingWords({ size: 'large' })).toBe('');
  });
});

describe('marks on the map', () => {
  it('draws one mark per spot: test first, then cleaned, then steer clear, then by size', () => {
    expect(spotMark({ status: 'open' })).toBe('waste-small');
    expect(spotMark({ status: 'overdue', size: 'large' })).toBe('waste-large');
    expect(spotMark({ status: 'open', size: 'small', steerClear: true })).toBe('steer');
    expect(spotMark({ status: 'cleaned', steerClear: true })).toBe('cleaned');
    expect(spotMark({ status: 'cleaned', test: true })).toBe('test');
  });
  it('makes a bigger spot a bigger dot', () => {
    expect(MARK_RADIUS['waste-small']).toBeLessThan(MARK_RADIUS['waste-medium']);
    expect(MARK_RADIUS['waste-medium']).toBeLessThan(MARK_RADIUS['waste-large']);
  });
});
