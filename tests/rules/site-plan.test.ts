import { describe, expect, it } from 'vitest';
import { clusterSpots, sitePlan } from '@/lib/rules/sitePlan';

/** Meters north and east of a corner. A degree of latitude is about 111,195 m on the sphere the app measures with. */
const at = (north: number, east = 0) => ({ lat: 40.718 + north / 111_195, lng: -73.957 + east / (111_195 * Math.cos((40.718 * Math.PI) / 180)) });

describe('where spots cluster', () => {
  it('groups spots within 10 m of the one in the middle, largest first, each spot once', () => {
    //                 0      1      2       3        4        5
    const spots = [at(0), at(8), at(16), at(100), at(105), at(300)];
    expect(clusterSpots(spots)).toEqual([[0, 1, 2], [3, 4]]);
  });
  it('finds none when spots are apart, or there are none', () => {
    expect(clusterSpots([at(0), at(11)])).toEqual([]);
    expect(clusterSpots([])).toEqual([]);
  });
});

describe('the plan', () => {
  it('draws one meter as one unit, north up, with a margin', () => {
    const p = sitePlan([at(0, 0), at(30, 40)], undefined, 5)!;
    expect(p.width).toBeCloseTo(50, 0);
    expect(p.height).toBeCloseTo(40, 0);
    expect(p.spots[0][1]).toBeCloseTo(35, 0); // the southern one is lower
    expect(p.spots[1].map(Math.round)).toEqual([45, 5]);
    expect(p.outline).toEqual([]);
  });
  it('fits the outline too, and is nothing without spots or an outline', () => {
    const p = sitePlan([at(0)], [[at(0, 20).lng, at(0).lat], [at(0).lng, at(20).lat]], 0)!;
    expect(Math.round(p.width)).toBe(20);
    expect(p.outline).toHaveLength(2);
    expect(sitePlan([])).toBeNull();
  });
});
