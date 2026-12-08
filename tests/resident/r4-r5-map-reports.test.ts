// R4 (map without waste photos), R5 (my reports and the cleaned banner).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MyReport } from '@/lib/data/DataStore';
import type { AppNotification, Tag } from '@/lib/data/types';
import { WILLIAMSBURG_VIEW } from '@/lib/geo/williamsburg';
import { BottomNavView, CleanedBanners, PageHeader, ReportRow } from '@/components/resident/ui';
import { bannerText, cleanedBanners, formatAgo, formatDuration, projectToViewport } from '@/components/resident/helpers';
import { tagStatusWord } from '@/lib/ui/status';
import { tagFeatureCollection } from '@/lib/ui/map';

const NOW = '2026-12-08T12:00:00.000Z';
const tag = (over: Partial<Tag>): Tag => ({
  id: 't1', point: { lat: 40.7135, lng: -73.9535 }, h3: 'x', zoneId: 'south-side', status: 'open', reporterId: 'resident-1',
  createdAt: '2026-12-08T10:00:00.000Z', duplicateCount: 0, ...over,
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

describe('R4 the map never shows waste', () => {
  const files = [...sourceFiles('components/resident'), ...sourceFiles('app/(resident)')];
  it('resident screens do not read photos or touch storage directly', () => {
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/listPhotos|from 'dexie'|LocalStore|indexedDB|\.photos\b/);
    }
  });
  it('the only <img> is the pre-send preview on the report screen', () => {
    const withImg = files.filter((f) => /<img\b/.test(readFileSync(f, 'utf8')));
    expect(withImg).toEqual([join('app/(resident)/r/report/page.tsx')]);
  });
  it('places a point at the centre of the view in the middle of the box', () => {
    const p = projectToViewport({ lat: WILLIAMSBURG_VIEW.center[1], lng: WILLIAMSBURG_VIEW.center[0] }, WILLIAMSBURG_VIEW.center, WILLIAMSBURG_VIEW.zoom, 400, 300);
    expect(p.x).toBeCloseTo(200); expect(p.y).toBeCloseTo(150);
  });
  it('puts east to the right and north up', () => {
    const c = { lat: WILLIAMSBURG_VIEW.center[1], lng: WILLIAMSBURG_VIEW.center[0] };
    const p = projectToViewport({ lat: c.lat + 0.001, lng: c.lng + 0.001 }, WILLIAMSBURG_VIEW.center, WILLIAMSBURG_VIEW.zoom, 400, 300);
    expect(p.x).toBeGreaterThan(200); expect(p.y).toBeLessThan(150);
  });
});

describe('R4 cleaned spots fade on the public map', () => {
  it('uses the shared feature builder: full strength at cleaning, faded after 24 h, no photo fields', () => {
    const cleaned = tag({ status: 'cleaned', cleanedAt: NOW });
    const fresh = tagFeatureCollection([cleaned], NOW).features[0].properties;
    const later = tagFeatureCollection([cleaned], new Date(Date.parse(NOW) + 24 * 36e5).toISOString()).features[0].properties;
    expect(fresh.opacity).toBe(1);
    expect(later.opacity).toBeLessThan(0.2);
    expect(Object.keys(fresh)).not.toContain('photo');
  });
  it('does not set up MapLibre by hand: style and worker come from lib/ui/map', () => {
    const pick = readFileSync('components/resident/PickMap.tsx', 'utf8');
    expect(pick).toContain('MAP_STYLE'); expect(pick).toContain('MAP_WORKER_URL');
    expect(pick).not.toMatch(/openfreemap|maplibre-gl-worker/);
  });
});

describe('R5 my reports', () => {
  it('uses plain status words, with Reported as In review', () => {
    const w = (s: Tag['status']) => tagStatusWord(s, 'resident');
    expect(w('reported')).toBe('In review');
    expect(w('open')).toBe('Open');
    expect(w('overdue')).toBe('Open'); // residents never see "Overdue"
    expect(w('assigned')).toBe('Assigned');
    expect(w('cleaned')).toBe('Cleaned');
    expect(w('not_cleanable')).toBe('Not cleanable');
  });
  it('formats durations and ages', () => {
    expect(formatDuration(0.2)).toBe('under a minute');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(80)).toBe('1 h 20 min');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatAgo('2026-12-08T11:20:00.000Z', NOW)).toBe('40 min ago');
  });
  it('shows time to clean on a cleaned report, status as text', () => {
    const r: MyReport = { tag: tag({ status: 'cleaned', cleanedAt: '2026-12-08T11:20:00.000Z', size: 'large', surface: 'tree_pit' }), minutesToClean: 80 };
    const html = renderToStaticMarkup(createElement('ul', null, createElement(ReportRow, { report: r, now: NOW })));
    expect(html).toContain('Cleaned in 1 h 20 min');
    expect(html).toContain('>Cleaned<');
    expect(html).toContain('Large · Tree pit');
  });
  it('says in review for a first report', () => {
    const html = renderToStaticMarkup(createElement('ul', null, createElement(ReportRow, { report: { tag: tag({ status: 'reported' }), minutesToClean: null }, now: NOW })));
    expect(html).toContain('In review');
  });
  it('builds banners from unread tag_cleaned notifications only', () => {
    const n = (id: string, over: Partial<AppNotification>): AppNotification => ({ id, userId: 'resident-1', type: 'tag_cleaned', tagId: 't1', at: NOW, ...over });
    const reports: MyReport[] = [{ tag: tag({ status: 'cleaned' }), minutesToClean: 95 }];
    const banners = cleanedBanners([n('a', {}), n('b', { readAt: NOW }), n('c', { type: 'new_tag' })], reports);
    expect(banners).toEqual([{ id: 'a', tagId: 't1', minutes: 95 }]);
    expect(bannerText(banners[0])).toBe('One of your spots was cleaned. It took 1 h 35 min.');
    expect(bannerText({ id: 'z', minutes: null })).toBe('One of your spots was cleaned.');
    const html = renderToStaticMarkup(createElement(CleanedBanners, { items: banners, onDismiss: () => {} }));
    expect(html).toContain('Got it');
  });
});

describe('resident sub-pages carry the demo role switcher, like /r home', () => {
  it.each(['report', 'reports', 'dropoffs', 'profile'])('/r/%s renders RoleSwitcher in its header', (name) => {
    const src = readFileSync(`app/(resident)/r/${name}/page.tsx`, 'utf8');
    expect(src).toContain("import { RoleSwitcher } from '@/components/RoleSwitcher'");
    expect(src).toContain('aside={<RoleSwitcher />}');
  });
  it('PageHeader renders the aside slot', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { title: 'Profile', aside: createElement('span', null, 'ASIDE') }));
    expect(html).toContain('ASIDE');
    expect(html).toContain('size-11'); // back button, 44 px
  });
});

describe('navigation', () => {
  it('marks the current tab with aria-current and keeps targets 44 px or taller', () => {
    const html = renderToStaticMarkup(createElement(BottomNavView, { pathname: '/r/reports' }));
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('min-h-11');
    for (const label of ['Map', 'Report', 'My reports', 'Profile']) expect(html).toContain(label);
  });
});
