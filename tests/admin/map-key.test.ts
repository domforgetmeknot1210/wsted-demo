import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MAP_KEY, MapKey } from '@/components/admin/MapKey';
import { TOKENS } from '@/lib/ui/tokens';

describe('map key', () => {
  const svg = (id: string) => renderToStaticMarkup(createElement('svg', null, MAP_KEY.find((k) => k.id === id)!.mark));
  it('draws every mark differently, in the colours the map uses', () => {
    expect(new Set(MAP_KEY.map((k) => svg(k.id))).size).toBe(MAP_KEY.length);
    expect(svg('new')).toContain(TOKENS.ink);
    expect(svg('aging')).toContain(TOKENS.markAging);
    expect(svg('assigned')).toContain(TOKENS.markAging);
    expect(svg('overdue')).toContain(TOKENS.overdue);
  });
  it('says each one in words, never by colour alone', () => {
    const html = renderToStaticMarkup(createElement(MapKey));
    for (const k of MAP_KEY) expect(html).toContain(k.label);
    expect(html).not.toMatch(/yellow|black|orange/i);
  });
});
