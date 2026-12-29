import { describe, expect, it } from 'vitest';
import { accuracyLeewayM, distanceM, pointInPolygon, reportZone, zoneFor, insideServiceArea, withinOnSiteRadius } from '@/lib/rules/geo';
import { h3For } from '@/lib/rules/h3';
import { DOG_PARKS } from '@/lib/geo/dogParks';
import { withGreenpoint } from '@/lib/geo/neighborhood';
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
    expect(insideServiceArea({ lat: 40.75, lng: -73.99 })).toBe(false);
  });
  it('treats a ring as closed', () => {
    const square: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
    expect(pointInPolygon({ lat: 0.5, lng: 0.5 }, square)).toBe(true);
    expect(pointInPolygon({ lat: 1.5, lng: 0.5 }, square)).toBe(false);
  });
});

// Addresses and landmarks with known positions, on both sides of every edge.
describe('the area reports are taken from: Williamsburg and Greenpoint', () => {
  const zones = withGreenpoint(ZONES);
  const inside: [string, number, number, string][] = [
    ['Manhattan Avenue Park, at the tip of Greenpoint', 40.73897, -73.95519, 'greenpoint'],
    ['Greenpoint ferry landing, on the river', 40.73145, -73.96323, 'greenpoint'],
    ['Transmitter Park', 40.72984, -73.96077, 'greenpoint'],
    ['Newtown Creek Nature Walk', 40.73694, -73.94693, 'greenpoint'],
    ['McGolrick Park', 40.72327, -73.9436, 'greenpoint'],
    ['Bushwick Inlet Park', 40.72231, -73.96131, 'waterfront'],
    ['Domino Park, on the river', 40.71488, -73.96785, 'waterfront'],
    ['Domino Park dog run', 40.7132, -73.96853, 'waterfront'],
    ['Schaefer Landing', 40.70922, -73.96925, 'waterfront'],
    ['45 Division Ave', 40.7072, -73.96718, 'waterfront'],
    ['701 Bedford Ave', 40.70025, -73.95709, 'south-side'],
    ['Flushing Av station (G)', 40.6998, -73.95006, 'south-side'],
    ['942 Flushing Ave', 40.7026, -73.93362, 'east-williamsburg'],
    ['1087 Flushing Ave', 40.70491, -73.9286, 'east-williamsburg'],
    ['255 Randolph St, by the Queens line', 40.71085, -73.92243, 'east-williamsburg'],
    ['Metropolitan Avenue Bridge', 40.71431, -73.93123, 'east-williamsburg'],
  ];
  it.each(inside)('takes %s', (_name, lat, lng, zone) => { expect(reportZone({ lat, lng }, zones)?.id).toBe(zone); });

  it.each([
    ['Hunters Point South Park, Queens', 40.74229, -73.96068],
    ['Onderdonk House, Queens', 40.71092, -73.92003],
    ['3-77 Onderdonk Ave, Ridgewood', 40.70816, -73.9139],
    ['Knickerbocker Ave in Bushwick', 40.7013, -73.9235],
    ['970 Kent Ave, Bedford-Stuyvesant', 40.69138, -73.95903],
    ['Steiner Studios, in the Navy Yard', 40.70067, -73.96706],
    ['East Village, across the river', 40.7265, -73.9787],
  ])('refuses %s', (_name, lat, lng) => { expect(insideServiceArea({ lat, lng })).toBe(false); });

  it('takes every dog park on the map', () => {
    expect(DOG_PARKS.filter((p) => !reportZone(p.point, zones)).map((p) => p.name)).toEqual([]);
  });
  it('keeps a Greenpoint already in the database, and an empty store empty', () => {
    const own = { ...zones[4], overdueMinutes: 60 };
    expect(withGreenpoint([...ZONES, own])).toEqual([...ZONES, own]);
    expect(withGreenpoint([])).toEqual([]);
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
