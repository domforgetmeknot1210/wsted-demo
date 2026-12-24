// The words on the card for a tapped mark: what it is, and which part of the neighborhood.
import { describe, expect, it } from 'vitest';
import { placeName, spotAbout, spotTitle } from '@/components/resident/helpers';
import type { PublicTag } from '@/lib/data/types';

const spot = (over: Partial<PublicTag> = {}): PublicTag => ({ id: 'a', point: { lat: 40.7181, lng: -73.9571 }, status: 'open', createdAt: '2026-12-24T12:00:00Z', ...over });

describe('the card for a tapped mark', () => {
  it('names the neighborhood, and nothing outside the area', () => {
    expect(placeName({ lat: 40.7181, lng: -73.9571 })).toMatch(/\w/);
    expect(placeName({ lat: 40.65, lng: -73.7 })).toBe('');
  });
  it('says what each mark is', () => {
    expect(new Set([spot(), spot({ steerClear: true }), spot({ status: 'cleaned' }), spot({ test: true })].map(spotTitle)).size).toBe(4);
    expect(spotTitle(spot({ steerClear: true }))).toBe('Steer clear');
    expect(typeof spotAbout(spot())).toBe('string');
  });
});
