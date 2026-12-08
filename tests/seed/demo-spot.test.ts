import { describe, expect, it } from 'vitest';
import { generateSeed, DEMO_NOW } from '@/lib/seed';
import { DEMO_ACCOUNTS, DEMO_SPOT } from '@/lib/seed/accounts';
import { distanceM, zoneFor } from '@/lib/rules/geo';
import { ZONES } from '@/lib/geo/williamsburg';
import { RULES } from '@/lib/rules/config';

describe('DEMO_SPOT', () => {
  for (const now of [DEMO_NOW, '2026-12-08T03:00:00.000Z', '2027-01-15T18:00:00.000Z']) {
    it(`sits in the demo contractor's zone and clear of active tags (now ${now})`, () => {
      const seed = generateSeed({ now });
      const contractor = seed.profiles.find((p) => p.id === DEMO_ACCOUNTS.contractor)!;
      expect(zoneFor(DEMO_SPOT, ZONES)?.id).toBe(contractor.zoneId);
      expect(contractor.onShift).toBe(true);
      const active = seed.tags.filter((t) => ['reported', 'open', 'overdue', 'assigned', 'on_site'].includes(t.status));
      for (const t of active) expect(distanceM(DEMO_SPOT, t.point)).toBeGreaterThan(RULES.duplicateRadiusM);
    });
  }
});
