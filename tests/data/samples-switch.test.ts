// The photo check and the 311 draft may only ever show in the browser-only build.
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
const shows = async (data: string | undefined, check: string | undefined) => {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_DATA', data); vi.stubEnv('NEXT_PUBLIC_PHOTO_CHECK', check);
  return (await import('@/lib/ui/features')).PHOTO_CHECK_SAMPLES;
};

it('needs both settings, so the shared build never shows them', async () => {
  expect(await shows('local', 'samples')).toBe(true);
  for (const [data, check] of [['supabase', 'samples'], [undefined, 'samples'], ['local', undefined], ['local', 'true'], ['local', '']]) expect(await shows(data, check)).toBe(false);
});
