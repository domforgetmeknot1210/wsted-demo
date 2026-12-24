// @vitest-environment jsdom
// The intro page and its terms, in a simulated page: what shows first, when it goes away and when it comes back.
import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeedData } from '@/lib/data/types';
import { LocalStore } from '@/lib/data/LocalStore';
import { ZONES } from '@/lib/geo/williamsburg';
import { TERMS, TERMS_VERSION } from '@/lib/rules/terms';
import { writeConsent } from '@/lib/ui/consent';

const at = vi.hoisted(() => ({ store: null as unknown }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/useStore', () => ({ useStore: () => at.store }));

const seed = (): SeedData => ({ zones: ZONES, profiles: [{ id: 'res', role: 'resident', displayName: 'Rae', reportCount: 0 }], dropoffs: [], tags: [], events: [], dropoffLogs: [] });

let root: Root | null = null;
let store: LocalStore;
const text = () => document.body.textContent ?? '';
const until = (check: () => unknown) => vi.waitFor(() => { if (!check()) throw new Error(`Not yet. On screen: ${text()}`); }, { timeout: 3000, interval: 10 });
const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === name);
const box = () => document.querySelector<HTMLInputElement>('input[type=checkbox]');

async function open() {
  const { TermsGate } = await import('@/components/resident/TermsGate');
  root = createRoot(document.body.appendChild(document.createElement('div')));
  root.render(createElement(TermsGate, null, createElement('p', null, 'THE MAP')));
}
function close() { root?.unmount(); root = null; document.body.innerHTML = ''; }

beforeEach(async () => {
  store = new LocalStore({ dbName: `terms-${Math.random()}`, seed, sessionKey: `t-${Math.random()}` });
  await store.resetDemo(); await store.signInAs('res');
  at.store = store;
  writeConsent({ version: 'none', at: '' }); localStorage.clear();
});
afterEach(async () => { close(); await store.destroy(); });

describe('the intro page', () => {
  it('comes before any resident screen, with an empty box and Continue off', async () => {
    await open();
    await until(() => text().includes('A community waste management project for cleaner streets'));
    expect(text()).not.toContain('THE MAP');
    expect(box()!.checked).toBe(false);
    expect(button('Continue')!.disabled).toBe(true);
    expect((await store.whoami())!.termsVersion).toBeUndefined();
  });
  it('says who it is for, how it works and what it will not do, and only calls clean-ups coming soon', async () => {
    await open();
    await until(box);
    expect(text()).toContain('turn a small action into a large impact');
    expect([...document.querySelectorAll('ol li')]).toHaveLength(3);
    expect([...document.querySelectorAll('ul li')]).toHaveLength(3);
    expect(text()).toContain('clean-ups are coming soon');
    expect(text()).not.toMatch(/gets? cleaned/);
  });
  it('lets someone in once they tick the box, and records it on the phone and the account', async () => {
    await open();
    await until(box);
    box()!.click();
    await until(() => !button('Continue')!.disabled);
    button('Continue')!.click();
    await until(() => text().includes('THE MAP'));
    await vi.waitFor(async () => { expect(await store.whoami()).toMatchObject({ termsVersion: TERMS_VERSION, termsAcceptedAt: expect.any(String) }); });
    await vi.waitFor(() => { expect(JSON.parse(localStorage.getItem('wsted.terms')!)).toMatchObject({ version: TERMS_VERSION, saved: true }); });
  });
  it('shows the terms and comes back with the box still ticked', async () => {
    await open();
    await until(box);
    box()!.click();
    button('terms')!.click();
    await until(() => text().includes(TERMS[0].text));
    for (const t of TERMS) expect(text()).toContain(t.title);
    button('Back')!.click();
    await until(box);
    expect(box()!.checked).toBe(true);
  });
  it('does not come back on the next visit, but does when the terms change', async () => {
    localStorage.setItem('wsted.terms', JSON.stringify({ version: TERMS_VERSION, at: '2026-12-22', saved: true }));
    await open();
    await until(() => text().includes('THE MAP'));
    close();
    localStorage.setItem('wsted.terms', JSON.stringify({ version: 'older', at: '2026-01-01', saved: true }));
    await open();
    await until(box);
  });
  it('still lets someone in when the server cannot record it, and tries again on the next visit', async () => {
    const save = vi.spyOn(store, 'acceptTerms').mockRejectedValueOnce(new Error('offline'));
    await open();
    await until(box);
    box()!.click();
    await until(() => !button('Continue')!.disabled);
    button('Continue')!.click();
    await until(() => text().includes('THE MAP'));
    await until(() => save.mock.calls.length === 1);
    close();
    await open();
    await vi.waitFor(() => { expect(JSON.parse(localStorage.getItem('wsted.terms')!)).toMatchObject({ saved: true }); });
    expect(save).toHaveBeenCalledTimes(2);
  });
});

describe('the feedback form', () => {
  const type = (el: HTMLTextAreaElement, value: string) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const field = <T extends Element>(id: string) => document.querySelector<T>(`#${id}`)!;
  const choose = (kind: string) => document.querySelector<HTMLInputElement>(`input[name=kind][value=${kind}]`)!.click();
  async function openForm() {
    const { default: Page } = await import('@/app/(resident)/r/feedback/page');
    root = createRoot(document.body.appendChild(document.createElement('div')));
    root.render(createElement(Page));
    await until(() => button('Send') && !button('Send')!.disabled);
  }
  it('asks for both parts, then saves the comment and says thank you', async () => {
    const send = vi.spyOn(store, 'sendFeedback');
    await openForm();
    button('Send')!.click();
    await until(() => text().includes('Choose what it’s about'));
    expect(send).not.toHaveBeenCalled();
    choose('idea');
    type(field<HTMLTextAreaElement>('feedback-text'), 'More bins please');
    button('Send')!.click();
    await until(() => text().includes('Thank you'));
    expect(send).toHaveBeenCalledWith({ kind: 'idea', text: 'More bins please' });
  });
  it('keeps the comment when it cannot be saved', async () => {
    vi.spyOn(store, 'sendFeedback').mockRejectedValue(new Error('no table'));
    await openForm();
    choose('broken');
    type(field<HTMLTextAreaElement>('feedback-text'), 'Map is blank');
    button('Send')!.click();
    await until(() => text().includes('couldn’t save your comment'));
    expect(field<HTMLTextAreaElement>('feedback-text').value).toBe('Map is blank');
  });
});
