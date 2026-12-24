// @vitest-environment jsdom
// The browser-only build as someone opens it for the first time: nothing is stored, and there is no Reset button.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { getStore } from '@/lib/data';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';

describe('browser-only build, first visit', () => {
  it('loads the sample data by itself, once, and lets a resident and an admin in', async () => {
    const store = getStore();
    const [me, chosen] = await Promise.all([store.whoami(), store.signInAs(DEMO_ACCOUNTS.admin)]);
    expect(me?.role).toBe('resident'); // a new tab is a resident, without asking
    expect(chosen.role).toBe('admin');
    expect((await store.whoami())?.role).toBe('admin'); // and nothing undoes a choice made meanwhile
    await store.signInAs(DEMO_ACCOUNTS.resident);
    const tag = await store.createTag({ point: { lat: 40.7192, lng: -73.9522 } });
    await store.signInAs(DEMO_ACCOUNTS.admin);
    const tags = await store.listTags();
    expect(tags.length).toBeGreaterThan(100);
    expect(tags.some((t) => t.id === tag.id)).toBe(true); // a later sign-in does not load it all again
  });
});
