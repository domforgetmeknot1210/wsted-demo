// Feedback and terms through the shared build's real route, with an in-memory database.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { TERMS_VERSION } from '@/lib/rules/terms';
import { emptyMemory, memory } from '../helpers/memoryServer';

vi.mock('@/lib/server/PgDocDb', () => import('../helpers/memoryServer'));
vi.mock('next/server', () => ({ after: () => {} }));
vi.hoisted(() => {
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
  process.env.POSTGRES_URL = 'postgres://test';
  process.env.NEXT_PUBLIC_DEMO_MODE = 'true';
});
const { POST } = await import('@/app/api/store/route');

const PHONE = 'phone-aaaaaaaaaaaaaaaa';
const OTHER = 'phone-bbbbbbbbbbbbbbbb';
const CODE = 'a long shared passcode';
let cookie = '';

async function call(method: string, args: unknown[] = [], o: { phone?: string; as?: string; team?: boolean } = {}) {
  const headers: Record<string, string> = { 'x-wsted-device': o.phone ?? PHONE, 'content-type': 'application/json', host: 'localhost', origin: 'http://localhost' };
  if (o.as) headers['x-wsted-as'] = o.as;
  if (o.team) headers.cookie = cookie;
  const res = await POST(new Request('http://localhost/api/store', { method: 'POST', headers, body: JSON.stringify({ method, args }) }));
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return res.json() as Promise<{ ok: boolean; code?: string; result?: unknown }>;
}
const asAdmin = { as: DEMO_ACCOUNTS.admin, team: true };

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 202 })));
  process.env.WSTED_TEAM_PASSCODE = CODE;
  await emptyMemory();
  await call('whoami');
});
afterEach(() => { vi.unstubAllGlobals(); delete process.env.WSTED_TEAM_PASSCODE; });

describe('feedback', () => {
  it('reaches the admin list from a phone with no passcode, with the phone’s made-up name', async () => {
    expect(await call('sendFeedback', [{ kind: 'idea', text: 'More bins' }])).toMatchObject({ ok: true });
    expect(await call('unlockTeam', [CODE])).toMatchObject({ ok: true });
    const list = await call('listFeedback', [], asAdmin);
    expect(list.result).toMatchObject([{ kind: 'idea', text: 'More bins', from: expect.stringMatching(/^Neighbor /) }]);
    const [{ id }] = list.result as { id: string }[];
    await call('markFeedbackDone', [id, true], asAdmin);
    expect((await call('listFeedback', [], asAdmin)).result).toMatchObject([{ doneAt: expect.any(String) }]);
    await call('deleteFeedback', [id], asAdmin);
    expect((await call('listFeedback', [], asAdmin)).result).toEqual([]);
  });
  it('stays closed to a phone without the passcode', async () => {
    await call('sendFeedback', [{ kind: 'idea', text: 'More bins' }]);
    expect(await call('listFeedback', [], { phone: OTHER, as: DEMO_ACCOUNTS.admin })).toMatchObject({ ok: false, code: 'passcode_required' });
  });
  it('stops one phone at 5 an hour, and leaves others alone', async () => {
    for (let i = 0; i < 5; i++) expect(await call('sendFeedback', [{ kind: 'other', text: `n${i}` }])).toMatchObject({ ok: true });
    expect(await call('sendFeedback', [{ kind: 'other', text: 'one more' }])).toMatchObject({ ok: false, code: 'rate_limited' });
    expect(await call('sendFeedback', [{ kind: 'other', text: 'hello' }], { phone: OTHER })).toMatchObject({ ok: true });
  });
  it('refuses an unknown category or an empty comment', async () => {
    expect(await call('sendFeedback', [{ kind: 'x', text: 'hi' }])).toMatchObject({ ok: false, code: 'bad_feedback' });
    expect(await call('sendFeedback', [])).toMatchObject({ ok: false, code: 'bad_feedback' });
    expect(await memory.dexie.feedback.count()).toBe(0);
  });
  it('survives Reset demo', async () => {
    await call('sendFeedback', [{ kind: 'idea', text: 'Keep me' }]);
    await call('unlockTeam', [CODE]);
    expect(await call('resetDemo', [], asAdmin)).toMatchObject({ ok: true });
    expect((await call('listFeedback', [], asAdmin)).result).toMatchObject([{ text: 'Keep me' }]);
  });
});

describe('terms', () => {
  it('records the version and the time on the phone’s own account', async () => {
    expect(await call('acceptTerms', [TERMS_VERSION])).toMatchObject({ ok: true });
    expect((await call('whoami')).result).toMatchObject({ termsVersion: TERMS_VERSION, termsAcceptedAt: expect.any(String) });
    expect((await call('whoami', [], { phone: OTHER })).result).not.toHaveProperty('termsVersion');
  });
  it('refuses a version that is not the current one', async () => {
    expect(await call('acceptTerms', ['2020-01-01'])).toMatchObject({ ok: false, code: 'conflict' });
  });
});
