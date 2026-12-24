// @vitest-environment jsdom
// R1, R3: one report right after another. The real report screen and the real browser data store, in a simulated page;
// only the phone's location, the map tiles and the photo clean-up are stand-ins.
import 'fake-indexeddb/auto';
import { Activity, createElement, type ActivityProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point, SeedData } from '@/lib/data/types';
import { DataError } from '@/lib/data/errors';
import { LocalStore } from '@/lib/data/LocalStore';
import { ZONES } from '@/lib/geo/williamsburg';
import { RULES } from '@/lib/rules/config';
import { leavePhoto, takeWaitingPhoto } from '@/lib/ui/pendingPhoto';

const A = { lat: 40.7192, lng: -73.9522 };
const B = { lat: 40.7171, lng: -73.9561 }; // several blocks from A
const PIN = { lat: 40.7181, lng: -73.9571 };

const at = vi.hoisted(() => ({ store: null as unknown }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/components/useStore', () => ({ useStore: () => at.store }));
vi.mock('@/components/resident/PickMap', async () => {
  const { createElement: h } = await import('react');
  return {
    PickMap: ({ value, start, onPick }: { value: Point | null; start?: Point | null; onPick: (p: Point) => void }) =>
      h('button', { 'data-map': '', 'data-pin': value ? 'yes' : 'no', 'data-start': start ? `${start.lat},${start.lng}` : '', onClick: () => onPick(PIN) }, 'map'),
  };
});

const seed = (): SeedData => ({
  zones: ZONES, profiles: [{ id: 'res', role: 'resident', displayName: 'Rae', reportCount: 0 }],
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
const corner = () => new File(['x'], 'corner.jpg', { type: 'image/jpeg' });
/** Takes a photo with whichever camera button is on screen, by its words. */
async function photo(name: 'Take photo' | 'Log another' | 'Retake' = 'Take photo') {
  const camera = () => [...document.querySelectorAll('label')].find((l) => l.textContent === name)?.querySelector<HTMLInputElement>('input[type=file]');
  await until(camera);
  const input = camera()!;
  Object.defineProperty(input, 'files', { configurable: true, value: [corner()] });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await until(() => document.querySelector('img'));
}
const saved = async () => (await store.listMyReports()).map((r) => r.tag).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((t) => ({ lat: t.point.lat, lng: t.point.lng }));

async function open() {
  store = new LocalStore({ dbName: `b2b-${Math.random()}`, seed, sessionKey: 'b2b', sanitizePhoto: async () => new Blob(['clean']) });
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
  // The page starts looking for a place a moment after it opens. Without this wait a test could count that search as its own.
  await until(() => gps.options.length > 0);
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

const found = () => /Place found/.test(text());
const logged = () => /Spot logged/.test(text());

describe('one photo, then the next', () => {
  it('Log another opens the camera from the same page, and each spot keeps its own place', async () => {
    await open();
    await photo(); await until(found); await press('Send'); await until(logged);
    gps.here = B;
    await photo('Log another'); await until(found); await press('Send'); await until(logged);
    expect(await saved()).toEqual([A, B]);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('ten in a row all go through, and the eleventh says when the next one can go', async () => {
    expect(RULES.reportRateLimitPerHour).toBe(10);
    await open();
    for (let i = 0; i < 10; i++) {
      gps.here = { lat: A.lat - i * 0.0004, lng: A.lng };
      await photo(i ? 'Log another' : 'Take photo'); await until(found); await press('Send'); await until(logged);
    }
    expect(new Set((await saved()).map((p) => p.lat)).size).toBe(10);
    gps.here = B;
    await photo('Log another'); await until(found); await press('Send');
    await until(() => /10 spots in the last hour\. You can log the next one at \d+:\d\d [AP]M\. Your photo is still here/.test(text()));
    expect(document.querySelector('img')).not.toBeNull();
    expect(await saved()).toHaveLength(10);
  }, 20_000);

  it('a photo taken on the map is waiting here, and is used once', async () => {
    leavePhoto(corner());
    await open();
    await until(() => document.querySelector('img') && found());
    expect(takeWaitingPhoto()).toBeNull();
    await press('Send'); await until(logged);
    expect(await saved()).toEqual([A]);
  });

  it('asks for nothing but the photo and the place', async () => {
    await open();
    await photo(); await until(found);
    expect(text()).not.toMatch(/Size|Large|Sidewalk|Curb/);
    expect([...document.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['map', 'Send']);
  });

  it('the confirmation waits for you instead of moving to the map by itself', async () => {
    await open();
    await photo(); await until(found); await press('Send'); await until(logged);
    await new Promise((r) => setTimeout(r, 7_300)); // it used to leave after 7 seconds
    expect(router.push).not.toHaveBeenCalled();
    await press('Back to the map');
    expect(router.push).toHaveBeenCalledWith('/r');
  }, 12_000);

  it('never carries the first place into the second spot, even when the phone goes quiet', async () => {
    await open();
    await photo(); await until(found); await press('Send'); await until(logged);
    gps.mode = 'silent';
    await photo('Log another');
    await until(() => /Finding you/.test(text()));
    expect(map()!.dataset.pin).toBe('no');
    expect(map()!.dataset.start).toBe(`${A.lat},${A.lng}`); // the map opens near the last corner, with no pin
    await press('Send'); await until(() => /We need a location/.test(text()));
    expect(await saved()).toEqual([A]);
    map()!.click(); await until(() => /Pin placed/.test(text()));
    expect(text()).not.toMatch(/We need a location/);
    await press('Send'); await until(logged);
    expect(await saved()).toEqual([A, PIN]);
  });

  it('a new photo asks the phone for a new position, not one it saved earlier', async () => {
    await open();
    gps.here = B;
    await photo(); await until(found);
    expect(gps.options.at(-1)!.maximumAge).toBe(0);
    await press('Send'); await until(logged);
    expect(await saved()).toEqual([B]);
  });

  it('leaving the page and coming back starts clean', async () => {
    gps.mode = 'denied';
    await open();
    await photo(); await until(map); map()!.click(); await until(() => /Pin placed/.test(text()));
    show('hidden'); await new Promise((r) => setTimeout(r, 50)); show('visible');
    await until(() => /Take photo/.test(text()));
    expect(document.querySelector('img')).toBeNull();
    gps.mode = 'silent';
    await photo(); await until(() => /Finding you/.test(text()));
    expect(text()).not.toMatch(/Pin placed/);
  });

  it('a second spot from the very same place still asks if it is the same one', async () => {
    await open();
    await photo(); await until(found); await press('Send'); await until(logged);
    await photo('Log another'); await until(() => /Already reported nearby/.test(text()));
    await press('Same one'); await until(() => /Counted/.test(text()));
    expect(await saved()).toHaveLength(1);
    await photo('Log another'); await until(() => /Already reported nearby/.test(text()));
    await press('It’s a different one'); await press('Send'); await until(logged);
    expect(await saved()).toHaveLength(2);
  });
});

describe('a weak connection', () => {
  /** The report is saved, but its answer never reaches the phone. */
  function loseAnswers(times: number) {
    const real = store.createTag.bind(store);
    store.createTag = async (input) => { const t = await real(input); if (times-- > 0) throw new DataError('offline'); return t; };
  }
  it('tries again by itself, and the spot is logged once', async () => {
    await open(); loseAnswers(1);
    await photo(); await until(found); await press('Send'); await until(logged);
    expect(await saved()).toEqual([A]);
  });
  it('says so when that fails too, keeps the photo, and Send does not ask about its own report', async () => {
    await open(); loseAnswers(2);
    await photo(); await until(found); await press('Send');
    await until(() => /No connection\. Check your signal, then try again\. Your photo is still here/.test(text()));
    expect(document.querySelector('img')).not.toBeNull();
    await press('Send'); await until(logged);
    expect(text()).not.toMatch(/Already reported nearby/);
    expect(await saved()).toEqual([A]);
  });
});

describe('slow or refused location', () => {
  it('has a map to tap from the start, says so after about 5 seconds, and uses an answer that comes later', async () => {
    gps.mode = 'silent';
    await open();
    await photo();
    expect(map()).not.toBeNull();
    const from = Date.now();
    await until(() => button('Find me again'), 7_000);
    expect(Date.now() - from).toBeGreaterThan(4_000);
    expect(text()).toMatch(/taking a while/);
    Object.assign(gps, { mode: 'found', here: B });
    await press('Find me again'); await until(found);
    expect(map()!.dataset.pin).toBe('yes');
    await press('Send'); await until(logged);
    expect(await saved()).toEqual([B]);
  }, 12_000);

  it('location refused: a pin on the map sends', async () => {
    gps.mode = 'denied';
    await open();
    await photo(); await until(() => /Location is off/.test(text()));
    map()!.click(); await until(() => /Pin placed/.test(text()));
    await press('Send'); await until(logged);
    expect(await saved()).toEqual([PIN]);
  });

  it('outside the area: says so and keeps the photo, and moving the pin sends it', async () => {
    gps.here = { lat: 40.7423, lng: -73.9607 }; // Hunters Point, Queens
    await open();
    await photo(); await until(found); await press('Send');
    await until(() => /outside Williamsburg and Greenpoint/.test(text()));
    expect(document.querySelector('img')).not.toBeNull();
    map()!.click(); await until(() => /Pin placed/.test(text())); await press('Send'); await until(logged);
    expect(await saved()).toEqual([PIN]);
  });

  it('looks again when the page comes back from the camera without an answer', async () => {
    gps.mode = 'silent';
    await open();
    await photo(); await until(() => /Finding you/.test(text()));
    const asked = gps.options.length;
    gps.mode = 'found';
    document.dispatchEvent(new Event('visibilitychange'));
    await until(found);
    expect(gps.options).toHaveLength(asked + 1);
    expect(gps.live.size).toBe(1); // the dropped search is stopped, not left running
  });
});
