// @vitest-environment jsdom
// The browser-only build on a first visit: Send can be pressed before the sample data is in and the resident is signed in.
import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { getStore } from '@/lib/data';

it('a report sent before the first sign-in has finished waits for it', async () => {
  const store = getStore();
  const [tag] = await Promise.all([store.createTag({ point: { lat: 40.7192, lng: -73.9522 } }), store.whoami()]);
  expect(tag.status).toBe('open');
  expect((await store.listMyReports()).map((r) => r.tag.id)).toContain(tag.id);
});
