// Server only. A crew member's own sign-in. Their code is checked once, then the phone keeps a signed cookie: page
// scripts cannot read it and it works for that phone only. It ends after 30 days, and at once when an admin removes the
// person or gives them a new code, because every request checks the list.
import { createHmac } from 'node:crypto';
import type { CrewRecord } from '@/lib/data/types';
import { DataError } from '@/lib/data/errors';
import { crewByCode } from '@/lib/rules/crew';
import { addressKey } from './addressLimit';
import { hostedDb } from './hosted';
import { sameSecret } from './teamPass';

const DAYS = 30;
const MAX_TRIES = 10;
const TRY_WINDOW_MS = 15 * 60_000;
const serverKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? '';
const secure = process.env.NODE_ENV === 'production';
const COOKIE = secure ? '__Host-wsted_crew' : 'wsted_crew';

const cookie = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
export const clearCrewCookie = () => cookie('', 0);

/** The stored hash goes into the key, so a new code ends the old sessions. */
const sign = (c: CrewRecord, device: string, expires: number) =>
  createHmac('sha256', createHmac('sha256', serverKey()).update(`crew:${c.codeHash}`).digest()).update(`${device}.${c.id}.${expires}`).digest('hex');

async function crewList(): Promise<CrewRecord[]> {
  const row = await hostedDb().db.settings.get('crew');
  return row?.id === 'crew' ? row.list : [];
}

/** The crew member this phone is signed in as, or null. The database is read only when there is a cookie to check. */
export async function crewFrom(req: Request, device: string): Promise<string | null> {
  if (!serverKey()) return null;
  const raw = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const m = /^([a-z0-9_]{5,40})\.(\d{13})\.([0-9a-f]{64})$/.exec(raw ?? '');
  if (!m || Number(m[2]) <= Date.now()) return null;
  const member = (await crewList()).find((c) => c.id === m[1]);
  return member && sameSecret(m[3], sign(member, device, Number(m[2]))) ? member.id : null;
}

/** Checks a typed code. Wrong tries are limited per network address, as for the team passcode. */
export async function crewSignIn(req: Request, device: string, typed: unknown): Promise<{ id: string; cookie: string }> {
  if (!serverKey()) throw new DataError('passcode_required', 'Crew sign-in is off');
  const db = hostedDb();
  const key = addressKey('crew_tries', req, serverKey());
  if (await db.countTry(key, TRY_WINDOW_MS) > MAX_TRIES) throw new DataError('rate_limited', 'Too many tries. Wait 15 minutes, then try again.');
  const member = await crewByCode(await crewList(), typed);
  if (!member) throw new DataError('passcode_wrong', 'That code is not right.');
  await db.forgetTries(key);
  const expires = Date.now() + DAYS * 86_400_000;
  return { id: member.id, cookie: cookie(`${member.id}.${expires}.${sign(member, device, expires)}`, DAYS * 86_400) };
}
