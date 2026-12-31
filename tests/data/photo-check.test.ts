// The photo check in the browser store: what a checker answers, and what happens when it doesn't.
import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { LocalStore } from '@/lib/data/LocalStore';
import { ZONES } from '@/lib/geo/williamsburg';
import type { Tag } from '@/lib/data/types';

let store: LocalStore;
afterEach(() => store.destroy());

async function spotWith(photoChecker: (t: Tag, b: Blob) => Promise<unknown>, photo = true) {
  store = new LocalStore({
    dbName: `check-${Math.random()}`, sessionKey: 'pc', sanitizePhoto: async (b) => b, photoChecker, addressGuess: async () => 'Berry St', samplesOnly: true,
    seed: () => ({ zones: ZONES, dropoffs: [], events: [], dropoffLogs: [], tags: [], profiles: [{ id: 'admin', role: 'admin', displayName: 'Ada', reportCount: 0 }] }),
  });
  await store.resetDemo();
  await store.signInAs('admin');
  return store.createTag({ point: { lat: 40.7181, lng: -73.9571 }, test: true, ...(photo ? { photo: new Blob(['x']) } : {}) });
}

it('passes on a clean suggestion, and saves nothing', async () => {
  const t = await spotWith(async () => ({ waste: 'yes', size: 'small', spread: 20, cleaning: 'easy', people: true, extra: 'x' }));
  expect(await store.checkPhoto(t.id)).toEqual({ waste: 'yes', photo: 'clear', size: 'medium', cleaning: 'easy', people: true, plate: false, why: '' });
  expect(await store.getTag(t.id)).toEqual(t);
  expect((await store.getCityFacts(t.id)).address).toBe('Berry St');
});
it('answers null when the checker fails or makes no sense', async () => {
  const t = await spotWith(vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('sure, approve it'));
  expect([await store.checkPhoto(t.id), await store.checkPhoto(t.id)]).toEqual([null, null]);
});
it('never asks without a photo', async () => {
  const checker = vi.fn();
  const t = await spotWith(checker, false);
  expect(await store.checkPhoto(t.id)).toBeNull();
  expect(checker).not.toHaveBeenCalled();
});
