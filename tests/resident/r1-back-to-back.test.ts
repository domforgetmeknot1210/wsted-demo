// @vitest-environment jsdom
// R1, R3: one report right after another. The real report screen and the real browser data store, in a simulated page;
// only the phone's location, the map tiles and the photo clean-up are stand-ins.
import 'fake-indexeddb/auto';
import { Activity, createElement, type ActivityProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point, SeedData } from '@/lib/data/types';
import { LocalStore } from '@/lib/data/LocalStore';
import { ZONES } from '@/lib/geo/williamsburg';
import { RULES } from '@/lib/rules/config';

const A = { lat: 40.7192, lng: -73.9522 };
const B = { lat: 40.7171, lng: -73.9561 }; // several blocks from A
const PIN = { lat: 40.7181, lng: -73.9571 };

const at = vi.hoisted(() => ({ store: null as unknown }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/components/useStore', () => ({ useStore: () => at.store }));
vi.mock('@/components/RoleSwitcher', () => ({ RoleSwitcher: () => null }));
vi.mock('@/components/resident/PickMap', async () => {
  const { createElement: h } = await import('react');
  return {
    PickMap: ({ value, start, onPick }: { value: Point | null; start?: Point | null; onPick: (p: Point) => void }) =>
      h('button', { 'data-map': '', 'data-pin': value ? 'yes' : 'no', 'data-start': start ? `${start.lat},${start.lng}` : '', onClick: () => onPick(PIN) }, 'map'),
  };
});

const seed = (reportCount: number) => (): SeedData => ({
  zones: ZONES, profiles: [{ id: 'res', role: 'resident', displayName: 'Rae', reportCount }],
  dropoffs: [], tags: [], events: [], dropoffLogs: [],
});

/** A phone location the test can steer. "silent" never answers, like a phone still waiting for permission. */
const gps = { mode: 'found' as 'found' | 'silent' | 'denied', here: A, options: [] as PositionOptions[], live: new Set<number>(), id: 0 };
const geolocation = {
  watchPosition(ok: PositionCallback, fail: PositionErrorCallback, options: PositionOptions) {
    const mine = ++gps.id;
    gps.live.add(mine); gps.options.push(options);
    setTimeout(() => {
      if (!gps.live.has(mine) || gps.mode === 'silent') return;
      if (gps.mode === 'denied') fail({ code: 1, message: 'denied' } as GeolocationPositionError);
      else ok({ coords: { latitude: gps.here.lat, longitude: gps.here.lng, accuracy: 8 }, timestamp: 0 } as GeolocationPosition);
    }, 20);
    return mine;
  },
  clearWatch(n: number) { gps.live.delete(n); },
};

let root: Root;
let store: LocalStore;
let show: (mode: 'visible' | 'hidden') => void;

const text = () => document.body.textContent ?? '';
const button = (name: string | RegExp) => [...document.querySelectorAll('button')].find((b) => (typeof name === 'string' ? b.textContent === name : name.test(b.textContent ?? '')));
const map = () => document.querySelector<HTMLButtonElement>('[data-map]');
const until = (check: () => unknown, timeout = 3000) => vi.waitFor(() => { if (!check()) throw new Error(`Not yet. On screen: ${text()}`); }, { timeout, interval: 10 });
async function press(name: string | RegExp) { await until(() => button(name)); button(name)!.click(); }
async function photo() {
  await until(() => document.querySelector('input[type=file]'));
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'corner.jpg', { type: 'image/jpeg' })] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('img'));
}
const saved = async () => (await store.listMyReports()).map((r) => r.tag).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((t) => ({ lat: t.point.lat, lng: t.point.lng }));

async function open(reportCount = RULES.newReporterModeration) {
  store = new LocalStore({ dbName: `b2b-${Math.random()}`, seed: seed(reportCount), sessionKey: 'b2b', sanitizePhoto: async () => new Blob(['clean']) });
  await store.resetDemo();
  await store.signInAs('res');
  at.store = store;
  const { default: ReportPage } = await import('@/app/(resident)/r/report/page');
  const el = document.body.appendChild(document.createElement('div'));
  root = createRoot(el);
  // Next hides a page you leave in the same way, and brings it back with everything it remembered.
  const page = createElement(ReportPage);
  show = (mode) => { const props: ActivityProps = { mode, children: page }; root.render(createElement(Activity, props)); };
  show('visible');
}

beforeEach(() => {
  Object.assign(gps, { mode: 'found', here: A, options: [], id: 0 });
  gps.live.clear();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation });
  URL.createObjectURL = () => 'blob:photo';
  URL.revokeObjectURL = () => {};
});
afterEach(async () => {
  root.unmount(); document.body.innerHTML = ''; router.push.mockClear();
  await new Promise((r) => setTimeout(r, 30));
  await store.destroy();
});

describe('R1 reports back to back', () => {
  it('Report another starts clean on the same page, and each report keeps its own place', async () => {
    await open();
    await photo(); await press(/Large/); await until(() => /Location found/.test(text()));
    await press('Send report'); await until(() => /Report sent/.test(text()));
    gps.here = B;
    await press('Report another');
    await until(() => button('Send report'));
    expect(document.querySelector('img')).toBeNull();
    expect(button(/Large/)!.getAttribute('aria-pressed')).toBe('false');
    await photo(); await until(() => /Location found/.test(text()));
    await press('Send report'); await until(() => /Report sent/.test(text()));
    expect(await saved()).toEqual([A, B]);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('the confirmation waits for you instead of moving to the map by itself', async () => {
    await open();
    await photo(); await until(() => /Location found/.test(text()));
    await press('Send report'); await until(() => /Report sent/.test(text()));
    await new Promise((r) => setTimeout(r, 7_300)); // it used to leave after 7 seconds
    expect(router.push).not.toHaveBeenCalled();
    expect(button('Report another')).toBeDefined();
  }, 12_000);

  it('never carries the first place into the second report, even when the phone goes quiet', async () => {
    await open();
    await photo(); await until(() => /Location found/.test(text()));
    await press('Send report'); await until(() => /Report sent/.test(text()));
    gps.mode = 'silent';
    await press('Report another'); await photo();
    await until(() => /Finding you/.test(text()));
    await press('Send report');
    await until(() => /We need a location/.test(text()) && map());
    expect(await saved()).toEqual([A]);
    expect(map()!.dataset.pin).toBe('no');
    expect(map()!.dataset.start).toBe(`${A.lat},${A.lng}`); // the map opens near the last corner, with no pin
    map()!.click(); await until(() => /Pin dropped/.test(text()));
    expect(text()).not.toMatch(/We need a location/);
    await press('Send report'); await until(() => /Report sent/.test(text()));
    expect(await saved()).toEqual([A, PIN]);
  });

  it('a new photo asks the phone for a new position, not one it saved earlier', async () => {
    await open();
    await until(() => /Location found/.test(text()));
    gps.here = B;
    await photo(); await until(() => /Location found/.test(text()));
    expect(gps.options.at(-1)!.maximumAge).toBe(0);
    await press('Send report'); await until(() => /Report sent/.test(text()));
    expect(await saved()).toEqual([B]);
  });

  it('leaving the page and coming back also starts clean', async () => {
    await open();
    await photo(); await until(() => /Location found/.test(text()));
    await press('Send report'); await until(() => /Report sent/.test(text()));
    show('hidden'); await new Promise((r) => setTimeout(r, 50));
    gps.mode = 'silent';
    show('visible');
    await until(() => button('Send report') && /Finding you/.test(text()));
    expect(text()).not.toMatch(/Report sent|Location found/);
  });

  it('an unsent photo and pin do not wait on the page for the next corner', async () => {
    gps.mode = 'denied';
    await open();
    await photo(); await until(() => map()); map()!.click(); await until(() => /Pin dropped/.test(text()));
    show('hidden'); await new Promise((r) => setTimeout(r, 50)); show('visible');
    await until(() => button('Take photo') || /Take photo/.test(text()));
    expect(document.querySelector('img')).toBeNull();
    expect(text()).not.toMatch(/Pin dropped/);
  });

  it('a second report from the very same spot still asks if it is the same one', async () => {
    await open();
    await photo(); await until(() => /Location found/.test(text()));
    await press('Send report'); await until(() => /Report sent/.test(text()));
    await press('Report another'); await photo();
    await until(() => /Already reported nearby/.test(text()));
    await press('Same one'); await until(() => /Counted with the first report/.test(text()));
    expect(button('Report another')).toBeDefined();
    expect(await saved()).toHaveLength(1);
  });

  it('stops at the hourly limit, which is still 10, and says so', async () => {
    expect(RULES.reportRateLimitPerHour).toBe(10);
    await open();
    for (let i = 0; i < 9; i++) await store.createTag({ point: { lat: A.lat - (i + 1) * 0.0004, lng: A.lng } });
    await photo(); await until(() => /Location found/.test(text()));
    await press('Send report'); await until(() => /Report sent/.test(text()));
    gps.here = B;
    await press('Report another'); await photo(); await until(() => /Location found/.test(text()));
    await press('Send report'); await until(() => /10 reports in the last hour/.test(text()));
  });
});

describe('R1 slow or refused location', () => {
  it('shows the map and a retry after about 5 seconds, and uses an answer that comes later', async () => {
    gps.mode = 'silent';
    await open();
    await photo();
    expect(map()).toBeNull();
    const from = Date.now();
    await until(() => map(), 7_000);
    expect(Date.now() - from).toBeGreaterThan(4_000);
    expect(text()).toMatch(/taking a while/);
    Object.assign(gps, { mode: 'found', here: B });
    await press('Try my location again'); await until(() => /Location found/.test(text()));
    expect(map()!.dataset.pin).toBe('yes'); // the map stays put, so nothing moves under a thumb
    await press('Send report'); await until(() => /Report sent/.test(text()));
    expect(await saved()).toEqual([B]);
  }, 12_000);

  it('location refused: the map is there, a dropped pin sends', async () => {
    gps.mode = 'denied';
    await open();
    await photo(); await until(() => map() && /Location is off/.test(text()));
    map()!.click(); await until(() => /Pin dropped/.test(text()));
    await press('Send report'); await until(() => /Report sent/.test(text()));
    expect(await saved()).toEqual([PIN]);
  });

  it('looks again when the page comes back from the camera without an answer', async () => {
    gps.mode = 'silent';
    await open();
    await until(() => gps.options.length === 1);
    gps.mode = 'found';
    document.dispatchEvent(new Event('visibilitychange'));
    await until(() => /Location found/.test(text()));
    expect(gps.options).toHaveLength(2);
    expect(gps.live.size).toBe(1); // the dropped search is stopped, not left running
  });
});
