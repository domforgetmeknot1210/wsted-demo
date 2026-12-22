import { describe, expect, it } from 'vitest';
import { accuracyLeewayM, distanceM, pointInPolygon, zoneFor, h3For, insideDemoArea, withinOnSiteRadius } from '@/lib/rules/geo';
import { ZONES } from '@/lib/geo/williamsburg';

describe('distanceM', () => {
  it('is zero for the same point', () => {
    expect(distanceM({ lat: 40.71, lng: -73.95 }, { lat: 40.71, lng: -73.95 })).toBe(0);
  });
  it('measures about 111 m per 0.001 degrees of latitude', () => {
    const d = distanceM({ lat: 40.71, lng: -73.95 }, { lat: 40.711, lng: -73.95 });
    expect(d).toBeGreaterThan(110);
    expect(d).toBeLessThan(112);
  });
});

describe('zones', () => {
  it('finds the zone a point sits in', () => {
    expect(zoneFor({ lat: 40.718, lng: -73.955 }, ZONES)?.id).toBe('north-side');
    expect(zoneFor({ lat: 40.708, lng: -73.954 }, ZONES)?.id).toBe('south-side');
  });
  it('returns undefined outside every zone', () => {
    expect(zoneFor({ lat: 40.75, lng: -73.99 }, ZONES)).toBeUndefined();
    expect(insideDemoArea({ lat: 40.75, lng: -73.99 })).toBe(false);
  });
  it('treats a ring as closed', () => {
    const square: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
    expect(pointInPolygon({ lat: 0.5, lng: 0.5 }, square)).toBe(true);
    expect(pointInPolygon({ lat: 1.5, lng: 0.5 }, square)).toBe(false);
  });
});

describe('h3For', () => {
  it('gives the same cell for nearby points and a resolution-10 index', () => {
    const a = h3For({ lat: 40.7181, lng: -73.9571 });
    const b = h3For({ lat: 40.71811, lng: -73.95711 });
    expect(a).toBe(b);
    expect(a).toMatch(/^8a/);
  });
});

describe('on-site rule: 25 m, plus the accuracy the phone reports, capped at 25 m', () => {
  const target = { lat: 40.71, lng: -73.95 };
  const at = (metres: number, accuracyM?: number) => ({ lat: target.lat + metres / 111_195, lng: target.lng, accuracyM });
  it('keeps the plain 25 m when the phone reports no accuracy', () => {
    expect(withinOnSiteRadius(at(24), target)).toBe(true);
    expect(withinOnSiteRadius(at(27), target)).toBe(false);
  });
  it('allows for an inexact fix', () => {
    expect(withinOnSiteRadius(at(40, 20), target)).toBe(true);
    expect(withinOnSiteRadius(at(48, 20), target)).toBe(false);
  });
  it('never gives more than 25 m of leeway, whatever a phone claims', () => {
    expect(withinOnSiteRadius(at(49, 5000), target)).toBe(true);
    expect(withinOnSiteRadius(at(52, 5000), target)).toBe(false);
    for (const bad of [-10, NaN, '9999' as unknown as number]) expect(accuracyLeewayM(at(0, bad))).toBe(0);
  });
});
