// @vitest-environment jsdom
// My spots: the two counts at the top are real spots only, and every spot is still in the list below them.
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { Tag } from '@/lib/data/types';

const at = vi.hoisted(() => ({ reports: [] as unknown[] }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/resident/useResident', () => {
  const store = { subscribe: () => () => {}, listMyReports: async () => at.reports, listNotifications: async () => [] };
  const me = { id: 'me', role: 'resident' };
  return { useResident: () => ({ store, me, ready: true }) };
});

const mine = (id: string, over: Partial<Tag>) => ({ tag: { id, point: { lat: 40.7181, lng: -73.9571 }, zoneId: 'north-side', status: 'open', live: true, createdAt: new Date().toISOString(), duplicateCount: 0, ...over } });
let root: Root;
afterEach(() => { root.unmount(); document.body.innerHTML = ''; });

it('counts real spots by where they stand, and leaves tests and samples out', async () => {
  at.reports = [mine('a', {}), mine('b', { status: 'reported' }), mine('c', { status: 'cleaned' }), mine('d', { test: true }), mine('e', { live: undefined }), mine('f', { status: 'rejected' as Tag['status'] })];
  const { default: Page } = await import('@/app/(resident)/r/reports/page');
  root = createRoot(document.body.appendChild(document.createElement('div')));
  root.render(createElement(Page));
  await vi.waitFor(() => { if (document.querySelectorAll('li').length !== 6) throw new Error(document.body.textContent!); });
  expect([...document.querySelectorAll('dl > div')].map((d) => [d.querySelector('dt')!.textContent, d.querySelector('dd')!.textContent])).toEqual([['On the street', '2'], ['Cleaned', '1']]);
  expect(document.body.textContent!.match(/Test spot, not in the count/g)).toHaveLength(2);
});
