import { describe, expect, it } from 'vitest';
import { generateSeed, DEMO_NOW } from '@/lib/seed';
import { DEMO_ACCOUNTS, DEMO_SPOT } from '@/lib/seed/accounts';
import { distanceM, zoneFor } from '@/lib/rules/geo';
import { ZONES } from '@/lib/geo/williamsburg';
import { RULES } from '@/lib/rules/config';
import { DEMO_SCATTER_M, atDemoSpot, scatteredDemoSpot } from '@/lib/ui/demo';

describe('DEMO_SPOT', () => {
  for (const now of [DEMO_NOW, '2026-12-08T03:00:00.000Z', '2027-01-15T18:00:00.000Z']) {
    it(`sits in the demo contractor's zone and clear of active tags (now ${now})`, () => {
      const seed = generateSeed({ now });
      const contractor = seed.profiles.find((p) => p.id === DEMO_ACCOUNTS.contractor)!;
      expect(zoneFor(DEMO_SPOT, ZONES)?.id).toBe(contractor.zoneId);
      expect(contractor.onShift).toBe(true);
      const active = seed.tags.filter((t) => ['reported', 'open', 'overdue', 'assigned', 'on_site'].includes(t.status));
      // Scattered demo spots stay clear of seeded tags too.
      for (const t of active) expect(distanceM(DEMO_SPOT, t.point)).toBeGreaterThan(RULES.duplicateRadiusM + DEMO_SCATTER_M);
    });
  }

  it('scatters demo reports 20 to 90 m from the spot, in the same zone, and consecutive ones apart', () => {
    for (let n = 0; n < 60; n++) {
      const p = scatteredDemoSpot(n);
      const d = distanceM(p, DEMO_SPOT);
      expect(d).toBeGreaterThanOrEqual(19.5); expect(d).toBeLessThanOrEqual(DEMO_SCATTER_M + 0.5);
      expect(zoneFor(p, ZONES)?.id).toBe('north-side');
      expect(atDemoSpot(p)).toBe(true);
      for (let k = 1; k <= 3; k++) expect(distanceM(p, scatteredDemoSpot(n + k))).toBeGreaterThan(RULES.duplicateRadiusM);
    }
  });
});
