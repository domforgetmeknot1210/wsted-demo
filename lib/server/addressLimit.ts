// Server only. A phone picks its own id, so a limit per phone alone can be walked around by making up new ones. This
// counts by network address as well. Only a scrambled form of the address is stored, and the scheduled job deletes it
// once its hour is over.
import { createHmac } from 'node:crypto';
import { DataError } from '@/lib/data/errors';
import { RULES } from '@/lib/rules/config';
import { hostedDb } from './hosted';

/** Vercel sets x-real-ip itself, so a caller cannot fake it. */
export const addressKey = (prefix: string, req: Request, secret: string) =>
  `${prefix}:${createHmac('sha256', secret).update(req.headers.get('x-real-ip') ?? 'unknown').digest('hex').slice(0, 24)}`;

export async function limitReportsByAddress(req: Request) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? '';
  // Counted before anything is saved, so many reports sent at once cannot slip past.
  const n = await hostedDb().countTry(addressKey('report_tries', req, secret), 60 * 60_000);
  if (n > RULES.reportsPerAddressPerHour) throw new DataError('rate_limited', 'Too many reports from this network in the last hour');
}
