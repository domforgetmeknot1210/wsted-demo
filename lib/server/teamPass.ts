// Server only. The team passcode: a phone has to enter it once before the server lets it act as crew or admin.
// The passcode lives in WSTED_TEAM_PASSCODE (Vercel, never in the repo). If it is not set, nobody gets in.
// A phone that enters it gets a signed cookie: page scripts cannot read it, it works for that phone only, runs out
// after 12 hours, and stops working as soon as the passcode is changed.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { DataError } from '@/lib/data/errors';
import { hostedDb } from './hosted';

const HOURS = 12;
const MAX_TRIES = 10;
const TRY_WINDOW_MS = 15 * 60_000;

// Read on each call, not once at start-up, so a missing value always means "no".
const passcode = () => process.env.WSTED_TEAM_PASSCODE?.trim() || null;
const serverKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? '';
// Browsers accept __Host- cookies over HTTPS only, for this exact site.
const secure = process.env.NODE_ENV === 'production';
const COOKIE = secure ? '__Host-wsted_team' : 'wsted_team';

const sha = (v: string) => createHash('sha256').update(v).digest();
/** Compares without giving away, through timing, how much of a guess was right. */
export const sameSecret = (a: string, b: string) => timingSafeEqual(sha(a), sha(b));

/** Both secrets go in, so the cookie cannot be used to guess the passcode, and changing either one ends every session. */
const sign = (code: string, device: string, expires: number) =>
  createHmac('sha256', createHmac('sha256', serverKey()).update(code).digest()).update(`${device}.${expires}`).digest('hex');

const cookie = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
export const clearTeamCookie = () => cookie('', 0);

/** True only for a request carrying a valid, unexpired pass made for this device. */
export function hasTeamPass(req: Request, device: string): boolean {
  const code = passcode();
  if (!code || !serverKey()) return false;
  const raw = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const m = /^(\d{13})\.([0-9a-f]{64})$/.exec(raw ?? '');
  return !!m && Number(m[1]) > Date.now() && sameSecret(m[2], sign(code, device, Number(m[1])));
}

/** Checks a typed passcode and returns the Set-Cookie value. Wrong tries are limited per network address. */
export async function unlockTeam(req: Request, device: string, typed: unknown): Promise<string> {
  const code = passcode();
  if (!code || !serverKey()) throw new DataError('passcode_required', 'No team passcode is set on the server, so crew and admin views are off.');
  // Vercel sets x-real-ip itself, so a caller cannot fake it. Only a scrambled form is stored.
  const from = req.headers.get('x-real-ip') ?? 'unknown';
  const key = `passcode_tries:${createHmac('sha256', serverKey()).update(from).digest('hex').slice(0, 24)}`;
  const db = hostedDb();
  // Counted before checking, so many guesses sent at once cannot slip past the limit.
  if (await db.countTry(key, TRY_WINDOW_MS) > MAX_TRIES) throw new DataError('rate_limited', 'Too many tries. Wait 15 minutes, then try again.');
  if (typeof typed !== 'string' || !sameSecret(typed.trim(), code)) throw new DataError('passcode_wrong', 'That passcode is not right.');
  await db.forgetTries(key);
  const expires = Date.now() + HOURS * 3_600_000;
  return cookie(`${expires}.${sign(code, device, expires)}`, HOURS * 3600);
}
