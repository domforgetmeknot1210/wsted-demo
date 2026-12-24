import { describe, expect, it } from 'vitest';
import { generateSeed, DEMO_NOW } from '@/lib/seed';
import { computeMetrics } from '@/lib/rules/metrics';
import { zoneBelowTarget } from '@/lib/rules/sla';

// Demo script step 1: the heat map page should single out South Side as below the on-time target.
describe('seed: on-time target', () => {
  for (const now of [DEMO_NOW, '2026-12-08T03:00:00.000Z', '2027-01-15T18:00:00.000Z']) {
    it(`only South Side is below target over the last week (now ${now})`, () => {
      const s = generateSeed({ now });
      const tags = s.tags.map((t) => ({ ...t, live: true })); // as if real: samples are never counted
      const period = { from: new Date(Date.parse(now) - 7 * 864e5).toISOString(), to: now };
      const below = s.zones.filter((z) => zoneBelowTarget(computeMetrics({ ...s, tags, period, now, zoneId: z.id })));
      expect(below.map((z) => z.id)).toEqual(['south-side']);
    });
  }
});
