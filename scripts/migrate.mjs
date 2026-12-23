// Applies supabase/migrations/*.sql to the shared database during the Vercel build, in order, once each.
// Skips quietly when no database is connected (the browser-only build). Uses keys stored in Vercel only.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';

// Direct (session) connection preferred for schema changes; pooled URL as a fallback.
const url = process.env.POSTGRES_URL_NON_POOLING ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL;
// Previews share the production database, so only production builds (and local runs) change its schema.
if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
  console.log(`[migrate] ${process.env.VERCEL_ENV} build: schema changes run only on production deploys; skipping.`);
  process.exit(0);
}
if (!url) {
  console.log('[migrate] No database connected; skipping (browser-only build).');
  process.exit(0);
}

const local = /127\.0\.0\.1|localhost/.test(url);
const sql = postgres(url, { max: 1, prepare: false, ssl: local ? false : 'require', onnotice: (n) => { if (n.code !== '42P07' && n.code !== '42710') console.log('[migrate]', n.message); } });
const dir = path.join(process.cwd(), 'supabase', 'migrations');

try {
  // Created and locked in one step, so the public key can never reach it, not even for a moment. This script connects
  // as the table's owner, which row level security does not restrict.
  await sql.begin(async (tx) => {
    await tx`create table if not exists wsted_migrations (name text primary key, applied_at timestamptz not null default now())`;
    await tx`alter table wsted_migrations enable row level security`;
  });
  const done = new Set((await sql`select name from wsted_migrations`).map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    const body = await readFile(path.join(dir, f), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into wsted_migrations (name) values (${f})`;
    });
    console.log(`[migrate] applied ${f}`);
  }
  console.log(`[migrate] database up to date (${files.length} migration file${files.length === 1 ? '' : 's'}).`);
} catch (e) {
  console.error('[migrate] failed:', e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
