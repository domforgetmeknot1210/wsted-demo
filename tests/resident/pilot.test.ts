// @vitest-environment jsdom
// The pilot page: it must not claim clients, show a price, or offer a form that goes nowhere.
import { createElement, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { Pilot } from '@/components/pilot/Pilot';
import { About } from '@/components/resident/About';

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

it('says it is a pilot looking for its first buildings, and labels the report as a sample', async () => {
  await open(Pilot);
  expect(text()).toContain('We’re looking for the first buildings to try it with.');
  expect(text()).toContain('Sample, not a real building');
  expect(text()).toContain('not a City service');
});
it('shows no price and collects nothing', async () => {
  await open(Pilot);
  expect(text()).not.toMatch(/\$\s?\d/);
  expect(document.querySelectorAll('form, input, textarea, select')).toHaveLength(0);
});
it('leads to the contact section, back to About and out over https', async () => {
  await open(Pilot);
  expect(document.querySelector('a[href="#contact"]')).not.toBeNull();
  expect(document.querySelector('section#contact a[href="https://itsthewaterboys.com"]')).not.toBeNull();
  expect(document.querySelector('a[aria-label="Back to About"]')!.getAttribute('href')).toBe('/r/about');
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')) { expect(a.href).toMatch(/^https:/); expect(a.target).toBe('_blank'); expect(a.rel).toContain('noopener'); }
});
it('opens from About', async () => {
  await open(About);
  expect(document.querySelector('a[href="/pilot"]')).not.toBeNull();
});
