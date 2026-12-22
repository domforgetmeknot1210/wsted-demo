// Scheduled by vercel.json, every 15 minutes on production. Vercel sends CRON_SECRET with each run; anyone else is
// turned away before the database is touched, and if the secret is not set nobody gets in.
import { hostedConfigured, runScheduledJobs } from '@/lib/server/hosted';
import { sameSecret } from '@/lib/server/teamPass';

export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || !sameSecret(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
    return Response.json({ ok: false }, { status: 401 });
  }
  if (!hostedConfigured()) return Response.json({ ok: false }, { status: 503 });
  const done = await runScheduledJobs();
  // A failed job shows up as a failed run in Vercel; the reason is in the server log, not in the answer.
  return Response.json({ ok: !done.failed.length, ...done }, { status: done.failed.length ? 500 : 200 });
}
