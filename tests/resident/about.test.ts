// @vitest-environment jsdom
// About and its FAQ: the promises, the way between the two, and links that open beside the app.
import { existsSync } from 'node:fs';
import { createElement, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { About } from '@/components/resident/About';
import { Faq } from '@/components/resident/Faq';
import { STEPS, WONT } from '@/components/resident/Intro';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/useStore', () => ({ useStore: () => null }));

let root: Root;
const text = () => document.body.textContent ?? '';
async function open(page: ComponentType) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  root.render(createElement(page));
  await vi.waitFor(() => { if (!document.querySelector('h1')) throw new Error('Not yet'); });
}
afterEach(() => { root.unmount(); document.body.innerHTML = ''; });
const outside = () => [...document.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')];

describe('About', () => {
  it('opens with why, lists the promises and leads to the FAQ', async () => {
    await open(About);
    expect(document.querySelector('h1')!.textContent).toBe('Getting our sh*t together');
    for (const t of WONT) expect(text()).toContain(t);
    expect(document.querySelector('a[href="/r/about/faq"]')).not.toBeNull();
  });
  it('shows a described picture of the app for each step, and only loads it when it is near', async () => {
    await open(About);
    const pictures = [...document.querySelectorAll('img')].filter((i) => i.src.includes('/about/'));
    expect(pictures).toHaveLength(STEPS.length);
    for (const p of pictures) {
      expect(p.alt).not.toBe('');
      expect(p.getAttribute('loading')).toBe('lazy');
      expect(existsSync(`public${new URL(p.src).pathname}`)).toBe(true);
    }
  });
});

describe('FAQ', () => {
  it('keeps every answer closed until it is tapped, and leads back to About', async () => {
    await open(Faq);
    const items = [...document.querySelectorAll('details')];
    expect(items).toHaveLength(12);
    expect(items.every((d) => !d.open)).toBe(true);
    expect(text()).toContain('We won’t sell people’s data.');
    expect(document.querySelector('a[aria-label="Back to About"]')!.getAttribute('href')).toBe('/r/about');
  });
});

it.each([['About', About], ['FAQ', Faq]])('%s opens other sites beside the app, over https', async (_, page) => {
  await open(page);
  expect(outside().length).toBeGreaterThan(0);
  for (const a of outside()) { expect(a.href).toMatch(/^https:/); expect(a.target).toBe('_blank'); expect(a.rel).toContain('noopener'); }
});
