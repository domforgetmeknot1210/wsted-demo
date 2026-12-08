// R6 (drop-offs), R7 (counter), R8 (volunteer).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DataError } from '@/lib/data/errors';
import type { Dropoff } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { distanceM } from '@/lib/rules/geo';
import { ConductCard, CounterStrip, DropoffCard, DropoffRow } from '@/components/resident/ui';
import { DEMO_SPOT, demoPointNear, isAt } from '@/lib/ui/demo';
import { DROPOFF_STATUS_WORDS } from '@/lib/ui/status';
import { readFileSync } from 'node:fs';
import { CODE_OF_CONDUCT, errorMessage, hereLine, sortDropoffs, weekPeriod, withinDropRange } from '@/components/resident/helpers';

const NOW = '2026-12-08T12:00:00.000Z';
const drop = (id: string, name: string, dLat: number, status: Dropoff['status'] = 'available'): Dropoff => ({
  id, name, zoneId: 'south-side', status, point: { lat: DEMO_SPOT.lat + dLat, lng: DEMO_SPOT.lng },
});

describe('R6 drop-offs', () => {
  const rows = [drop('far', 'N 7th St', 0.004), drop('near', 'Bedford Ave', 0.0005, 'full'), drop('mid', 'Driggs Ave', 0.002)];
  it('sorts nearest first when location is known, by name when it is not', () => {
    expect(sortDropoffs(rows, DEMO_SPOT).map((r) => r.dropoff.id)).toEqual(['near', 'mid', 'far']);
    expect(sortDropoffs(rows, null).map((r) => r.dropoff.id)).toEqual(['near', 'mid', 'far'].sort((a, b) => rows.find((r) => r.id === a)!.name.localeCompare(rows.find((r) => r.id === b)!.name)));
    expect(sortDropoffs(rows, null)[0].distanceM).toBeUndefined();
  });
  it('the demo spot at a drop-off is inside the on-site radius', () => {
    const d = drop('x', 'X', 0);
    expect(distanceM(demoPointNear(d.point), d.point)).toBeLessThanOrEqual(RULES.onSiteRadiusM);
    expect(withinDropRange(distanceM(demoPointNear(d.point), d.point))).toBe(true);
    expect(withinDropRange(RULES.onSiteRadiusM + 1)).toBe(false);
  });
  it('"at this drop-off" is isAt, so a demo location at another drop-off does not count', () => {
    const here = drop('here', 'Here', 0);
    const other = drop('other', 'Other', 0.004);
    const me = demoPointNear(here.point);
    expect(isAt(me, here.point)).toBe(true);
    expect(isAt(me, other.point)).toBe(false);
    expect(isAt(null, here.point)).toBe(false);
    const page = readFileSync('app/(resident)/r/dropoffs/page.tsx', 'utf8');
    expect(page).toContain("active={loc.source === 'demo' && isAt(loc.point, selected.dropoff.point)}");
  });
  it('status words come from the shared list', () => {
    const html = renderToStaticMarkup(createElement('ul', null, createElement(DropoffRow, { dropoff: drop('o', 'O', 0, 'out_of_service'), distanceM: 5, selected: false, onSelect: () => {} })));
    expect(html).toContain(`>${DROPOFF_STATUS_WORDS.out_of_service}<`);
  });
  it('says whether you are within range, using the configured radius', () => {
    expect(hereLine(10)).toContain(`within ${RULES.onSiteRadiusM} m`);
    expect(hereLine(180)).toContain('180 m away');
    expect(hereLine(undefined)).toMatch(/location/i);
  });
  it('shows the distance on too_far', () => {
    expect(errorMessage(new DataError('too_far', 'x', { distanceM: 41 }))).toMatch(/41 m away.*25 m/);
  });
  it('lists status as a word and keeps rows 44 px or taller', () => {
    const html = renderToStaticMarkup(createElement('ul', null, createElement(DropoffRow, { dropoff: rows[1], distanceM: 55, selected: true, onSelect: () => {} })));
    expect(html).toContain('>Full<');
    expect(html).toContain('55 m');
    expect(html).toContain('min-h-12');
    expect(html).toContain('aria-pressed="true"');
  });
  it('the selected card shows status and last emptied', () => {
    const d = { ...rows[0], lastServicedAt: '2026-12-08T09:00:00.000Z' };
    const html = renderToStaticMarkup(createElement(DropoffCard, { dropoff: d, distanceM: 12, now: NOW }));
    expect(html).toContain('Available');
    expect(html).toContain('3 h ago');
    expect(html).toContain('You’re here');
  });
});

describe('R7 neighborhood counter', () => {
  it('asks for the last seven days', () => {
    const p = weekPeriod(NOW);
    expect(p.to).toBe(NOW);
    expect(Date.parse(NOW) - Date.parse(p.from)).toBe(7 * 864e5);
  });
  it('shows three totals and no ranking or names', () => {
    const html = renderToStaticMarkup(createElement(CounterStrip, { stats: { cleaned: 214, cleanedByNeighbors: 38, bagsDroppedOff: 1102 } }));
    expect(html).toContain('214'); expect(html).toContain('38'); expect(html).toContain('1,102');
    for (const l of ['spots cleaned', 'by neighbors', 'bags dropped off']) expect(html).toContain(l);
    expect(html).not.toMatch(/rank|leaderboard|top /i);
  });
  it('shows a dash while loading', () => {
    expect(renderToStaticMarkup(createElement(CounterStrip, { stats: null }))).toContain('–');
  });
});

describe('R8 become a volunteer', () => {
  it('the code covers gloves and bags, hazards and private property', () => {
    const text = CODE_OF_CONDUCT.join(' ').toLowerCase();
    expect(text).toContain('gloves'); expect(text).toContain('bags'); expect(text).toContain('hazardous'); expect(text).toContain('private property');
  });
  it('the confirm button stays disabled until the code is accepted', () => {
    const off = renderToStaticMarkup(createElement(ConductCard, { accepted: false, onToggleAccept: () => {}, onConfirm: () => {} }));
    const on = renderToStaticMarkup(createElement(ConductCard, { accepted: true, onToggleAccept: () => {}, onConfirm: () => {} }));
    expect(off).toMatch(/<button[^>]*\sdisabled=""[^>]*>Become a volunteer/);
    expect(on).not.toMatch(/<button[^>]*\sdisabled=""[^>]*>Become a volunteer/);
    expect(on).toContain('type="checkbox"');
  });
  it('explains forbidden and photo problems in plain words', () => {
    expect(errorMessage(new DataError('forbidden'))).toMatch(/can’t do that/);
    expect(errorMessage(new DataError('bad_photo'))).toMatch(/Retake/);
  });
});
