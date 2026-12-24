// @vitest-environment jsdom
// The admin side on a phone: the real screens and the real browser data store; only the map is a stand-in.
import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeedData, Tag } from '@/lib/data/types';
import { DataError } from '@/lib/data/errors';
import { LocalStore } from '@/lib/data/LocalStore';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { ZONES } from '@/lib/geo/williamsburg';

const at = vi.hoisted(() => ({ store: null as unknown }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/admin' }));
vi.mock('@/components/useStore', () => ({ useStore: () => at.store }));
vi.mock('@/components/admin/AdminMap', async () => {
  const { createElement: h } = await import('react');
  return { AdminMap: ({ tags }: { tags: Tag[] }) => h('div', { 'data-map': tags.length }) };
});

const seed = (): SeedData => ({
  zones: ZONES, dropoffs: [], events: [], dropoffLogs: [],
  profiles: [
    { id: DEMO_ACCOUNTS.admin, role: 'admin', displayName: 'Ada', reportCount: 0 },
    { id: DEMO_ACCOUNTS.resident, role: 'resident', displayName: 'Rae', reportCount: 0 },
  ],
  tags: [],
});

let root: Root;
let store: LocalStore;
const text = () => document.body.textContent ?? '';
const button = (name: string | RegExp) => [...document.querySelectorAll('button')].find((b) => { const t = b.getAttribute('aria-label') ?? b.textContent ?? ''; return typeof name === 'string' ? t === name : name.test(t); });
const until = (check: () => unknown) => vi.waitFor(() => { if (!check()) throw new Error(`Not yet. On screen: ${text()}`); }, { timeout: 3000, interval: 10 });
async function press(name: string | RegExp) { await until(() => button(name) && !button(name)!.disabled); button(name)!.click(); }
const show = (el: React.ReactElement) => { root = createRoot(document.body.appendChild(document.createElement('div'))); root.render(el); };
const statuses = async () => (await store.listTags()).map((t) => t.status);

beforeEach(async () => {
  URL.createObjectURL = () => 'blob:photo'; URL.revokeObjectURL = () => {};
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  store = new LocalStore({ dbName: `spots-${Math.random()}`, seed, sessionKey: 'spots', sanitizePhoto: async () => new Blob(['clean']) });
  await store.resetDemo();
  await store.signInAs(DEMO_ACCOUNTS.resident);
  for (const lat of [40.7192, 40.7181]) await store.createTag({ photo: new Blob(['x']), point: { lat, lng: -73.9552 } });
  await store.signInAs(DEMO_ACCOUNTS.admin);
  at.store = store;
});
afterEach(async () => { root.unmount(); document.body.innerHTML = ''; router.push.mockClear(); await new Promise((r) => setTimeout(r, 30)); await store.destroy(); });

describe('admin lists', () => {
  it('checks a spot, rejects a spot, then marks one still there and cleaned up', async () => {
    const { default: Page } = await import('@/app/(admin)/admin/page');
    show(createElement(Page));
    await until(() => button('To check 2') && document.querySelector('img'));
    await press('Reject'); await until(() => button('To check 1'));
    await press('Approve'); await until(() => /Nothing to check/.test(text()) && button('On the street 1'));
    await press('On the street 1'); await until(() => document.querySelector('[data-map="1"]') && /Not looked at since/.test(text()));
    await press('Still there'); await until(() => /Still there just now/.test(text()));
    await press('Cleaned up'); await until(() => /Nothing on the street/.test(text()));
    expect((await statuses()).sort()).toEqual(['cleaned', 'rejected']);
  });

  it('rates a spot while checking it, and shows the ratings on the street', async () => {
    const { default: Page } = await import('@/app/(admin)/admin/page');
    show(createElement(Page));
    await until(() => button('To check 2'));
    expect(button('Small')!.getAttribute('aria-pressed')).toBe('true'); expect(button('Easy')!.getAttribute('aria-pressed')).toBe('true');
    await press('Large'); await press('Hard'); await until(() => /Needs a crew/.test(text()));
    await press('Approve'); await until(() => button('To check 1'));
    await press('Approve'); await until(() => /Nothing to check/.test(text())); // the next one starts on Small and Easy again
    await press('On the street 2'); await until(() => /Large, hard to clean\. Logged/.test(text()));
    expect(text()).toMatch(/Small, easy to clean\. Logged/);
  });

  it('marks a spot as a test, which leaves both lists until test spots are switched on', async () => {
    const { default: Page } = await import('@/app/(admin)/admin/page');
    const { AdminShell } = await import('@/components/admin/AdminShell');
    show(createElement(AdminShell, null, createElement(Page)));
    await until(() => button('To check 2'));
    await press('Mark as test'); await until(() => button('To check 1') && button('On the street 0'));
    await press('More'); await until(() => /Off for everyone\./.test(text()) && /1 test spot hidden/.test(text()));
    expect(text()).not.toMatch(/Reset demo/);
    document.querySelector<HTMLButtonElement>('[role=switch]')!.click();
    await until(() => /On for everyone\./.test(text()) && /1 test spot showing/.test(text()) && button('On the street 1'));
    expect(document.querySelector('[role=switch]')!.getAttribute('aria-checked')).toBe('true');
    await press('On the street 1'); await until(() => /Test spot, not in the count/.test(text()));
  });

  it('shows one spot at a time, and Skip moves on to the next', async () => {
    const { default: Page } = await import('@/app/(admin)/admin/page');
    show(createElement(Page));
    await until(() => button('Skip'));
    const [oldest, next] = (await store.listTags()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    expect(document.querySelectorAll('li')).toHaveLength(1);
    await press('Skip'); await press('Approve'); await until(() => button('To check 1'));
    const after = await store.listTags();
    expect(after.find((t) => t.id === next.id)!.checkedAt).toBeTruthy();
    expect(after.find((t) => t.id === oldest.id)!.checkedAt).toBeFalsy();
    expect(button('Skip')).toBeUndefined(); // nothing to skip to
  });

  it('says so when someone else closed the spot first', async () => {
    const { default: Page } = await import('@/app/(admin)/admin/page');
    show(createElement(Page));
    await until(() => button('To check 2'));
    vi.spyOn(store, 'moderate').mockRejectedValueOnce(new DataError('bad_transition', 'closed'));
    await press('Approve'); await until(() => /Someone already closed this one/.test(text()));
  });

  it('Map goes back as this phone’s own resident', async () => {
    const { AdminShell } = await import('@/components/admin/AdminShell');
    show(createElement(AdminShell, null, 'LISTS'));
    await until(() => /LISTS/.test(text()));
    expect(text()).not.toMatch(/dispatch|Drop-offs|First reports/i);
    await press('Map'); await until(() => router.push.mock.calls.length);
    expect(router.push).toHaveBeenCalledWith('/r');
    expect((await store.whoami())?.role).toBe('resident');
  });
});

describe('Team sign-in on the About page', () => {
  it('asks for the passcode when the server wants one, then opens admin', async () => {
    const signIn = vi.spyOn(store, 'signInAs').mockRejectedValueOnce(new DataError('passcode_required', 'locked'));
    const unlock = vi.spyOn(store, 'unlockTeam').mockRejectedValueOnce(new DataError('passcode_wrong', 'That passcode is not right.'));
    const { About } = await import('@/components/resident/About');
    show(createElement(About));
    await until(() => button('Team sign-in') && !button('Team sign-in')!.disabled);
    await press('Team sign-in'); await until(() => /Admin passcode/.test(text()));
    expect(router.push).not.toHaveBeenCalled();
    const type = (v: string) => { const i = document.querySelector<HTMLInputElement>('#team-passcode')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); };
    type('nope'); await press('Open admin'); await until(() => /not right/.test(text()));
    type('right'); await press('Open admin'); await until(() => router.push.mock.calls.length);
    expect(unlock).toHaveBeenCalledTimes(2); expect(signIn).toHaveBeenCalledTimes(2);
    expect(router.push).toHaveBeenCalledWith('/admin');
  });
});
