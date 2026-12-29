// The shared build's one data endpoint. Phones send { method, args }; the server runs the same DataStore logic
// over Postgres, so a modified phone cannot skip a rule. Only listed methods can be called, and everything beyond the
// resident's own needs the team passcode, checked here on every call before the database is touched.
import { after } from 'next/server';
import { DataError } from '@/lib/data/errors';
import { broadcast, callerStore, hostedConfigured, hostedDb, PASSCODE_REQUIRED, resolveSignIn, runLateJobs } from '@/lib/server/hosted';
import { limitReportsByAddress } from '@/lib/server/addressLimit';
import { clearTeamCookie, hasTeamPass, unlockTeam } from '@/lib/server/teamPass';
import { clearCrewCookie, crewFrom, crewSignIn } from '@/lib/server/crewPass';
import { BUILDING_METHODS, CREW_METHODS, CREW_MODE_METHODS, decodeArgs, HANDOVER_METHODS, needsPasscode, PARKED_METHODS, REMOTE_METHODS, type RemoteMethod } from '@/lib/data/wire';
import { CREW_MODE, HANDOVER, SHOW_BUILDINGS, SHOW_CREW } from '@/lib/ui/features';

export const maxDuration = 30;

export async function POST(req: Request) {
  if (!hostedConfigured()) return Response.json({ ok: false, code: 'not_implemented', message: 'The shared database is not connected' }, { status: 503 });
  const device = req.headers.get('x-wsted-device') ?? '';
  if (!/^[A-Za-z0-9-]{16,64}$/.test(device)) return Response.json({ ok: false, code: 'forbidden', message: 'Missing device id' }, { status: 400 });

  let body: { method?: string; args?: unknown[] };
  try { body = await req.json(); } catch { return Response.json({ ok: false, code: 'not_found', message: 'Bad request' }, { status: 400 }); }
  const method = body.method as RemoteMethod;
  if (body.args !== undefined && !Array.isArray(body.args)) return Response.json({ ok: false, code: 'not_found', message: 'Bad request' }, { status: 400 });
  if (!REMOTE_METHODS.includes(method)) return Response.json({ ok: false, code: 'not_found', message: 'Unknown method' }, { status: 404 });

  const off = (!SHOW_CREW && PARKED_METHODS.includes(method)) || (!CREW_MODE && CREW_MODE_METHODS.includes(method)) || (!SHOW_BUILDINGS && BUILDING_METHODS.includes(method)) || (!HANDOVER && HANDOVER_METHODS.includes(method));
  if (off) return Response.json({ ok: false, code: 'forbidden', message: 'This part of WSTED is off for now' });

  try {
    const args = decodeArgs(body.args ?? []);
    const team = hasTeamPass(req, device);
    if (method === 'teamAccess') return Response.json({ ok: true, result: team ? 'unlocked' : 'locked' });
    if (method === 'unlockTeam') return Response.json({ ok: true, result: null }, { headers: { 'Set-Cookie': await unlockTeam(req, device, args[0]) } });
    if (method === 'lockTeam') return Response.json({ ok: true, result: null }, { headers: { 'Set-Cookie': clearTeamCookie() } });
    const as = req.headers.get('x-wsted-as');
    if (method === 'enterCrewCode') {
      const crew = await crewSignIn(req, device, args[0]);
      return Response.json({ ok: true, result: await hostedDb().db.profiles.get(crew.id) }, { headers: { 'Set-Cookie': crew.cookie } });
    }
    if (method === 'leaveCrew') return Response.json({ ok: true, result: null }, { headers: { 'Set-Cookie': clearCrewCookie() } });
    const crewId = CREW_MODE ? await crewFrom(req, device) : null;
    if (method === 'getCrewMember') return Response.json({ ok: true, result: crewId ? await hostedDb().db.profiles.get(crewId) ?? null : null });
    const crewCall = !!crewId && as === crewId && CREW_METHODS.includes(method);
    if (!team && !crewCall && (needsPasscode(method) || (method === 'setVolunteer' && args[0]))) throw new DataError('passcode_required', PASSCODE_REQUIRED);

    if (method === 'createTag') await limitReportsByAddress(req);
    const caller = await callerStore(device, as, team, crewId);
    let result: unknown;
    if (method === 'signInAs') {
      const p = await resolveSignIn(caller, String(args[0]), team, crewId);
      result = p;
    } else {
      const fn = (caller.store as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method];
      result = await fn.apply(caller.store, args);
    }
    const changes = [...caller.changes];
    caller.changes.length = 0;
    await broadcast(changes);
    after(async () => {
      try { await runLateJobs(caller.store); await broadcast(caller.changes); } catch { /* next request retries */ }
    });
    return Response.json({ ok: true, result: result ?? null });
  } catch (e) {
    if (e instanceof DataError) return Response.json({ ok: false, code: e.code, message: e.message, detail: e.detail }, { status: 200 });
    console.error('[wsted] store call failed', method, e);
    return Response.json({ ok: false, code: 'not_implemented', message: 'Server error' }, { status: 500 });
  }
}
