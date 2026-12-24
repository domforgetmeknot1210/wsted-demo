// @vitest-environment jsdom
// The lock on the map, pressed while the resident screen is still signing its own resident in.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { ChangeMessage } from '@/lib/data/DataStore';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';

const at = vi.hoisted(() => ({ store: null as unknown }));
vi.mock('@/components/useStore', () => ({ useStore: () => at.store }));

it('opening admin is not undone by a late resident sign-in', async () => {
  let actor: string | null = null;
  const listeners: [string, (m: ChangeMessage) => void][] = [];
  const tell = (channel: ChangeMessage['channel']) => listeners.forEach(([c, l]) => { if (c === channel) l({ channel }); });
  const who = () => (actor ? { id: actor, role: actor === DEMO_ACCOUNTS.admin ? 'admin' : 'resident' } : null);
  at.store = {
    whoami: async () => who(),
    signInAs: async (id: string) => { actor = id; tell('session'); return who(); },
    subscribe: (c: string, l: (m: ChangeMessage) => void) => { listeners.push([c, l]); return () => {}; },
  };
  const { useResident } = await import('@/components/resident/useResident');
  const Screen = () => createElement('p', null, useResident().ready ? 'ready' : 'wait');
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  root.render(createElement(Screen));
  await vi.waitFor(() => expect(listeners.length).toBeGreaterThan(0));
  await (at.store as { signInAs(id: string): Promise<unknown> }).signInAs(DEMO_ACCOUNTS.admin);
  tell('profiles');
  await vi.waitFor(() => expect(document.body.textContent).toBe('ready'));
  await new Promise((r) => setTimeout(r, 20));
  expect(actor).toBe(DEMO_ACCOUNTS.admin);
  root.unmount();
});
