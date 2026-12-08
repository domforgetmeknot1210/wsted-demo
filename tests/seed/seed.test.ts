import { describe, expect, it } from 'vitest';
import { generateSeed, STREET_GRID } from '@/lib/seed/generate';
import { DEMO_ACCOUNTS, DEMO_NOW, seedLocal, seedSupabase } from '@/lib/seed';
import { ZONES } from '@/lib/geo/williamsburg';
import { pointInPolygon, zoneFor } from '@/lib/rules/geo';
import { DEFAULT_SEED } from '@/lib/seed/generate';

const NOW = DEMO_NOW;
const nowMs = Date.parse(NOW);
const seed = generateSeed({ now: NOW, seed: DEFAULT_SEED });
const minutes = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 60_000;
const onGrid = (v: number, origin: number, step: number) => {
  const k = (v - origin) / step;
  return Math.abs(k - Math.round(k)) < 1e-3;
};

describe('seed determinism', () => {
  it('two calls with the same options are deep equal and byte identical', () => {
    const again = generateSeed({ now: NOW, seed: DEFAULT_SEED });
    expect(again).toEqual(seed);
    expect(JSON.stringify(again)).toBe(JSON.stringify(seed));
  });

  it('seedLocal and seedSupabase return the same output', () => {
    expect(seedLocal()).toEqual(seedSupabase());
    expect(JSON.stringify(seedLocal())).toBe(JSON.stringify(seedSupabase()));
  });

  it('a different seed gives different tags', () => {
    const other = generateSeed({ now: NOW, seed: DEFAULT_SEED + 1 });
    expect(JSON.stringify(other.tags)).not.toBe(JSON.stringify(seed.tags));
  });
});

describe('profiles and accounts', () => {
  it('has the expected roster and demo accounts', () => {
    const byRole = (role: string) => seed.profiles.filter((p) => p.role === role);
    expect(byRole('admin').map((p) => p.id)).toEqual(['admin']);
    expect(byRole('contractor').map((p) => p.id)).toEqual(['contractor-1', 'contractor-2', 'contractor-3', 'contractor-4']);
    expect(byRole('volunteer')).toHaveLength(8);
    expect(byRole('resident')).toHaveLength(40);
    const c1 = seed.profiles.find((p) => p.id === 'contractor-1')!;
    expect(c1.zoneId).toBe('north-side');
    expect(c1.onShift).toBe(true);
    expect(seed.profiles.find((p) => p.id === 'contractor-2')!.onShift).toBe(true);
    for (const v of byRole('volunteer')) {
      expect(v.volunteerRadiusM).toBeGreaterThanOrEqual(200);
      expect(v.volunteerRadiusM).toBeLessThanOrEqual(400);
    }
    expect(DEMO_ACCOUNTS).toEqual({ resident: 'resident-1', contractor: 'contractor-1', volunteer: 'volunteer-1', admin: 'admin' });
    for (const id of Object.values(DEMO_ACCOUNTS)) expect(seed.profiles.some((p) => p.id === id)).toBe(true);
  });

  it('reportCount equals the number of tags each resident reported', () => {
    for (const p of seed.profiles) {
      const n = seed.tags.filter((t) => t.reporterId === p.id).length;
      expect(p.reportCount).toBe(n);
    }
  });

  it('zones are the four demo zones', () => {
    expect(seed.zones).toEqual(ZONES);
  });
});

describe('drop-offs', () => {
  it('has six drop-offs, one full, one out of service, rest available, all inside a zone', () => {
    expect(seed.dropoffs).toHaveLength(6);
    const statuses = seed.dropoffs.map((d) => d.status).sort();
    expect(statuses).toEqual(['available', 'available', 'available', 'available', 'full', 'out_of_service']);
    for (const d of seed.dropoffs) {
      expect(zoneFor(d.point, ZONES)?.id).toBe(d.zoneId);
    }
  });

  it('drop-off logs and events are consistent with final statuses', () => {
    for (const d of seed.dropoffs) {
      const last = seed.events.filter((e) => e.subject === 'dropoff' && e.subjectId === d.id).at(-1)!;
      expect(last.to).toBe(d.status);
    }
    for (const log of seed.dropoffLogs) {
      expect(seed.dropoffs.some((d) => d.id === log.dropoffId)).toBe(true);
      if (log.kind === 'drop') expect([1, 2, 3]).toContain(log.bags);
    }
  });
});

describe('tags', () => {
  it('every tag point is inside its zone polygon and on a street line', () => {
    for (const t of seed.tags) {
      const zone = ZONES.find((z) => z.id === t.zoneId)!;
      expect(pointInPolygon(t.point, zone.polygon)).toBe(true);
      expect(zoneFor(t.point, ZONES)?.id).toBe(t.zoneId);
      const onStreet = onGrid(t.point.lat, STREET_GRID.lat0, STREET_GRID.latStep) || onGrid(t.point.lng, STREET_GRID.lng0, STREET_GRID.lngStep);
      expect(onStreet).toBe(true);
    }
  });

  it('total is near 450 and every id is unique', () => {
    expect(seed.tags.length).toBeGreaterThan(400);
    expect(seed.tags.length).toBeLessThan(520);
    const ids = [
      ...seed.tags.map((t) => t.id),
      ...seed.events.map((e) => e.id),
      ...seed.profiles.map((p) => p.id),
      ...seed.dropoffs.map((d) => d.id),
      ...seed.dropoffLogs.map((l) => l.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every tag final status equals the to of its last event', () => {
    for (const t of seed.tags) {
      const last = seed.events.filter((e) => e.subject === 'tag' && e.subjectId === t.id).at(-1);
      expect(last?.to).toBe(t.status);
    }
  });

  it('cleaned tags have cleanedAt after createdAt and before now', () => {
    for (const t of seed.tags.filter((x) => x.status === 'cleaned')) {
      expect(t.cleanedAt).toBeDefined();
      expect(Date.parse(t.cleanedAt!)).toBeGreaterThan(Date.parse(t.createdAt));
      expect(Date.parse(t.cleanedAt!)).toBeLessThan(nowMs);
    }
  });

  it('events are sorted by time and each tag trail is chronological', () => {
    for (let i = 1; i < seed.events.length; i++) {
      expect(Date.parse(seed.events[i].at)).toBeGreaterThanOrEqual(Date.parse(seed.events[i - 1].at));
    }
    for (const t of seed.tags) {
      const trail = seed.events.filter((e) => e.subject === 'tag' && e.subjectId === t.id);
      expect(trail[0].to).toBe('reported');
      for (let i = 1; i < trail.length; i++) expect(trail[i].from).toBe(trail[i - 1].to);
    }
  });

  it('hits the active targets at now', () => {
    const count = (s: string) => seed.tags.filter((t) => t.status === s).length;
    expect(count('open')).toBeGreaterThanOrEqual(4);
    expect(count('open')).toBeLessThanOrEqual(8);
    expect(count('overdue')).toBe(3);
    expect(count('assigned')).toBe(3);
    expect(count('on_site')).toBe(1);
    expect(count('reported')).toBeGreaterThanOrEqual(1);
    for (const t of seed.tags.filter((x) => x.status === 'overdue')) {
      expect(minutes(t.createdAt, NOW)).toBeGreaterThan(360);
    }
    const claim = seed.tags.find((t) => t.status === 'assigned' && t.assigneeId?.startsWith('volunteer-'));
    expect(claim?.claimedUntil).toBeDefined();
    expect(Date.parse(claim!.claimedUntil!)).toBeGreaterThan(nowMs);
  });

  it('every tag was created before now', () => {
    for (const t of seed.tags) expect(Date.parse(t.createdAt)).toBeLessThan(nowMs);
  });

  it('South Side meets the 6 h SLA less often than North Side', () => {
    const met = (zoneId: string) => {
      const cleaned = seed.tags.filter((t) => t.zoneId === zoneId && t.status === 'cleaned');
      return cleaned.filter((t) => minutes(t.createdAt, t.cleanedAt!) <= 360).length / cleaned.length;
    };
    expect(met('south-side')).toBeLessThan(met('north-side'));
  });

  it('volunteers clean a larger share of waterfront tags than of other zones', () => {
    const volShare = (zoneId: string) => {
      const cleaned = seed.tags.filter((t) => t.zoneId === zoneId && t.status === 'cleaned');
      return cleaned.filter((t) => t.assigneeId?.startsWith('volunteer-')).length / cleaned.length;
    };
    expect(volShare('waterfront')).toBeGreaterThan(volShare('north-side'));
  });

  it('has a small share of rejected and not-cleanable tags with reasons', () => {
    const rejected = seed.tags.filter((t) => t.status === 'rejected').length;
    const notClean = seed.tags.filter((t) => t.status === 'not_cleanable');
    expect(rejected / seed.tags.length).toBeLessThan(0.06);
    expect(notClean.length).toBeGreaterThan(0);
    for (const t of notClean) expect(['not_found', 'inaccessible', 'hazardous']).toContain(t.closedReason);
  });
});
