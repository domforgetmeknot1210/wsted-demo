import { describe, expect, it } from 'vitest';
import { securityHeaders } from '@/lib/server/securityHeaders';
import { MAP_STYLE } from '@/lib/ui/map';

const csp = (env: Parameters<typeof securityHeaders>[0]) => Object.fromEntries(securityHeaders(env).find((h) => h.key === 'Content-Security-Policy')!.value.split('; ').map((d) => { const [k, ...v] = d.split(' '); return [k, v]; }));

describe('security headers', () => {
  it('allow the map, and this Supabase project only, for photos and live updates', () => {
    const p = csp({ supabaseUrl: 'https://abc.supabase.co' });
    expect(p['connect-src']).toEqual(["'self'", new URL(MAP_STYLE).origin, 'https://abc.supabase.co', 'wss://abc.supabase.co']);
    expect(p['img-src']).toEqual(expect.arrayContaining(['blob:', 'https://abc.supabase.co']));
    expect(p['worker-src']).toContain("'self'");
  });
  it('allow no wildcards, and no eval outside development', () => {
    const p = csp({ supabaseUrl: 'https://abc.supabase.co' });
    expect(Object.values(p).flat().filter((v) => /\*|unsafe-eval|^https?:$/.test(v as string))).toEqual([]);
    expect(csp({ dev: true })['script-src']).toContain("'unsafe-eval'");
  });
  it('work in the browser build, which has no Supabase', () => { expect(csp({ supabaseUrl: '' })['connect-src']).toHaveLength(2); });
});
