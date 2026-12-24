// Shared build, server side: "this changed" goes out on the private channel, which phones can hear but not send on.
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

it('sends each change once, on the private channel', async () => {
  vi.stubEnv('SUPABASE_URL', 'http://x.test'); vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'k');
  const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 202 }));
  vi.stubGlobal('fetch', send);
  const { broadcast } = await import('@/lib/server/hosted');
  await broadcast([{ channel: 'tags', id: 'a' }, { channel: 'tags', id: 'a' }]);
  expect(JSON.parse(send.mock.calls[0][1].body as string).messages).toEqual([{ topic: 'wsted', event: 'change', payload: { channel: 'tags', id: 'a' }, private: true }]);
});
