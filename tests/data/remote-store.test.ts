// @vitest-environment jsdom
// Shared build, phone side: what a screen is told when the connection drops, and catching up after the phone sleeps.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChangeMessage } from '@/lib/data/DataStore';
import type { DataError } from '@/lib/data/errors';

const live = vi.hoisted(() => ({ status: (() => {}) as (s: string) => void, change: (() => {}) as (m: { payload: unknown }) => void, joined: [] as unknown[] }));
vi.mock('@supabase/supabase-js', () => {
  const channel = {
    on: (_t: string, _f: unknown, cb: typeof live.change) => { live.change = cb; return channel; },
    subscribe: (cb?: typeof live.status) => { live.status = cb ?? (() => {}); return channel; },
  };
  return { createClient: () => ({ channel: (...args: unknown[]) => { live.joined = args; return channel; } }) };
});
const { RemoteStore } = await import('@/lib/data/RemoteStore');

const make = () => new RemoteStore({ supabaseUrl: 'http://x.test', supabaseKey: 'k', sanitizePhoto: async (b) => b });
const answer = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })));
const problem = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e as DataError; } throw new Error('It did not fail'); };
const point = { lat: 40.7192, lng: -73.9522 };

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('when a call fails', () => {
  it('no connection is "offline"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect((await problem(make().createTag({ point }))).code).toBe('offline');
  });
  it.each([['our own error', { ok: false, code: 'not_implemented', message: 'Server error' }, 500], ['a page from the host', '<html>Bad gateway</html>', 502]])('%s is "server_error", and its raw words are not shown', async (_n, body, status) => {
    answer(body, status);
    const e = await problem(make().createTag({ point }));
    expect(e.code).toBe('server_error');
    expect(e.message).not.toMatch(/Server error|html/);
  });
  it('an answer keeps its own code and detail', async () => {
    answer({ ok: false, code: 'too_far', message: 'You are 62 m away', detail: { distanceM: 62 } });
    expect(await problem(make().createTag({ point }))).toMatchObject({ code: 'too_far', detail: { distanceM: 62 } });
  });
});

it('listens on the private channel, where only the server can send', async () => {
  make().subscribe('all', () => {});
  await vi.waitFor(() => expect(live.joined).not.toEqual([]));
  expect(live.joined).toEqual(['wsted', { config: { private: true } }]);
});

describe('catching up', () => {
  let hidden = false;
  const look = (away: boolean) => { hidden = away; document.dispatchEvent(new Event('visibilitychange')); };
  let heard: ChangeMessage['channel'][];
  beforeEach(async () => {
    live.joined = [];
    vi.useFakeTimers(); hidden = false; heard = [];
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    make().subscribe('all', (m) => { heard.push(m.channel); });
    await vi.waitFor(() => expect(live.joined).not.toEqual([])); // the library has loaded
    live.status('SUBSCRIBED');
  });

  it('says everything may have changed after a long time in the background', () => {
    look(true); vi.advanceTimersByTime(60_000); look(false); vi.advanceTimersByTime(300);
    expect(heard).toEqual(expect.arrayContaining(['tags', 'notifications', 'feedback']));
    expect(heard).not.toContain('session'); // the account did not change
  });
  it('says nothing after a glance at another app, or on the first connection', () => {
    look(true); vi.advanceTimersByTime(5_000); look(false); vi.advanceTimersByTime(300);
    expect(heard).toEqual([]);
  });
  it('catches up once when live updates reconnect after a gap', () => {
    live.status('CHANNEL_ERROR'); live.status('SUBSCRIBED'); vi.advanceTimersByTime(300);
    expect(heard.filter((c) => c === 'tags')).toHaveLength(1);
  });
});
