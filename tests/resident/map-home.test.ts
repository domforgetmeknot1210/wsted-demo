// @vitest-environment jsdom
// The resident map screen: the heading, the key and the card for a tapped mark. The map itself is a stand-in.
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Bounds, Point, PublicTag } from '@/lib/data/types';

const at = vi.hoisted(() => ({ tags: [] as unknown[], here: null as unknown, fail: false, map: {} as Record<string, unknown> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/resident/useLocation', () => ({ useLocation: () => ({ point: at.here, locate: () => {} }) }));
vi.mock('@/components/resident/useResident', () => {
  const store = { subscribe: () => () => {}, listPublicMap: async () => { if (at.fail) throw new Error('offline'); return { tags: at.tags, dropoffs: [] }; } };
  return { useResident: () => ({ store }) };
});
vi.mock('@/components/resident/ResidentMap', () => ({ ResidentMap: (p: Record<string, unknown>) => { at.map = p; return null; } }));

const HERE: Point = { lat: 40.7181, lng: -73.9571 };
const spot = (i: number, over: Partial<PublicTag> = {}): PublicTag => ({ id: `t${i}`, point: HERE, status: 'open', createdAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), ...over });
const text = () => document.body.textContent ?? '';
const until = (check: () => unknown) => vi.waitFor(() => { if (!check()) throw new Error(`Not yet: ${text()}`); }, { timeout: 2000, interval: 10 });
let root: Root;
async function open(tags: PublicTag[], here: Point | null) {
  Object.assign(at, { tags, here, fail: false });
  const { default: Page } = await import('@/app/(resident)/r/page');
  root = createRoot(document.body.appendChild(document.createElement('div')));
  root.render(createElement(Page));
}
// jsdom has no dialogs that open.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
afterEach(() => { root.unmount(); document.body.innerHTML = ''; });
const level = () => document.querySelector('[data-level]')?.getAttribute('data-level');
const openKey = () => (at.map.onKey as () => void)();
const keyNames = () => [...document.querySelectorAll('dialog li b')].map((l) => l.textContent);
const tap = (id: string) => (at.map.onSelect as (id: string) => void)(id);

describe('resident map', () => {
  it('names the marks in the key: waste, steer clear, cleaned, drop-off', async () => {
    await open([], HERE); await until(() => level() === '0');
    expect(document.querySelector('h1')!.textContent).toBe('All clear No spots nearby');
    expect(document.querySelector('dialog')).toBeNull();
    openKey(); await until(() => document.querySelector('dialog'));
    expect(keyNames()).toEqual(['Waste', 'Steer clear', 'Cleaned', 'Drop-off']);
    expect(text()).toContain('Nearby means within a 5-minute walk of you.');
  });
  it('says how much waste is a short walk away', async () => {
    await open(Array.from({ length: 10 }, (_, i) => spot(i)), HERE); await until(() => level() === '3');
    expect(document.querySelector('h1')!.textContent).toBe('Heavy waste 10 spots nearby');
  });
  it('counts the map on screen when the phone is somewhere else, and says nothing before it knows', async () => {
    await open([spot(1)], { lat: 40.65, lng: -73.7 });
    await until(() => (at.map.tags as unknown[]).length === 1);
    expect(level()).toBeUndefined();
    const view: Bounds = { north: 40.72, south: 40.71, east: -73.95, west: -73.96 };
    (at.map.onView as (b: Bounds) => void)(view);
    await until(() => /1 spot in view/.test(text()));
    expect(level()).toBe('1');
  });
  it('never says "all clear" when the map could not load', async () => {
    await open([], HERE); root.unmount(); document.body.innerHTML = '';
    at.fail = true;
    const { default: Page } = await import('@/app/(resident)/r/page');
    root = createRoot(document.body.appendChild(document.createElement('div'))); root.render(createElement(Page));
    await until(() => /Couldn’t load the map/.test(text()));
    expect(level()).toBeUndefined();
  });
  it('explains each kind of mark when tapped, and shows a key line for tests only when there are some', async () => {
    await open([spot(1, { steerClear: true, stillThereAt: new Date(Date.now() - 40 * 60_000).toISOString() }), spot(2, { test: true })], HERE);
    await until(() => level() === '1');
    openKey(); await until(() => document.querySelector('dialog'));
    expect(keyNames()).toContain('Test spot');
    tap('t1'); await until(() => /Logged 2 h ago, still there 40 min ago/.test(text()));
    expect(document.querySelector('h2')!.textContent).toMatch(/^Steer clear /);
    tap('t2'); await until(() => /Not real waste\. Not in the count\./.test(text()));
    tap('park-domino'); await until(() => /Drop-off.*River St, by the water/.test(text()));
    document.querySelector<HTMLButtonElement>('button[aria-label=Close]')!.click();
    await until(() => !/River St/.test(text()));
  });
  it('links to About and the other two main screens, and has no way in to admin', async () => {
    await open([], HERE); await until(() => level() === '0');
    expect([...document.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/r/about', '/r', '/r/reports', '/r/feedback']);
    expect(document.querySelector('nav [aria-current=page]')!.textContent).toBe('Map');
    expect(text()).not.toMatch(/admin|sign-in/i);
  });
});
