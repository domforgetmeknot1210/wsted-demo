// F2: every table the app creates is locked (row level security on, no policies), including the list of migrations.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';

const root = path.resolve(__dirname, '../..');
const dir = path.join(root, 'supabase/migrations');
const migrations = readdirSync(dir).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
const script = readFileSync(path.join(root, 'scripts/migrate.mjs'), 'utf8');

describe('migrations, as written', () => {
  it('turns on row level security for every table a migration creates, with no policies', () => {
    const created = [...migrations.matchAll(/create table (?:if not exists )?(\w+)/gi)].map((m) => m[1]);
    expect(created.length).toBeGreaterThan(5);
    for (const t of created) expect(migrations, t).toMatch(new RegExp(`alter table ${t} enable row level security`, 'i'));
    expect(migrations).not.toMatch(/create policy|disable row level security/i);
  });
  it('locks wsted_migrations, both where it exists already and where the script creates it', () => {
    expect(migrations).toMatch(/alter table if exists wsted_migrations enable row level security/i);
    expect(script).toMatch(/alter table wsted_migrations enable row level security/i);
  });
});

// Runs with pnpm test:pg, in a database of its own that is dropped afterwards.
const URL_ = process.env.WSTED_TEST_PG_URL;
describe.skipIf(!URL_)('migrations, applied to Postgres', () => {
  const name = `wsted_migrate_test_${process.pid}`;
  const target = URL_ ? Object.assign(new URL(URL_), { pathname: `/${name}` }).toString() : '';
  const root_ = URL_ ? postgres(URL_, { max: 1, onnotice: () => {} }) : null;
  let sql: postgres.Sql;
  const migrate = () => execFileSync('node', ['scripts/migrate.mjs'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, VERCEL_ENV: '', POSTGRES_URL_NON_POOLING: target },
  });

  beforeAll(async () => {
    await root_!.unsafe(`create database ${name}`);
    sql = postgres(target, { max: 1, onnotice: () => {} });
    // Supabase's public role, with the same broad grants Supabase gives it. Only row level security stands in the way.
    await sql.unsafe(`do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
      grant usage on schema public to anon; alter default privileges in schema public grant all on tables to anon;`);
  });
  afterAll(async () => { await sql?.end(); await root_?.unsafe(`drop database if exists ${name} with (force)`); await root_?.end(); });

  const unlocked = async () => (await sql`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`).map((r) => r.relname);

  it('locks a table that an earlier version of the script left open, like the live one', async () => {
    await sql`create table wsted_migrations (name text primary key, applied_at timestamptz not null default now())`;
    expect(await unlocked()).toEqual(['wsted_migrations']);
    migrate();
    expect(await unlocked()).toEqual([]);
  });
  it('still records migrations and does nothing on a second run', async () => {
    const before = await sql`select name from wsted_migrations`;
    expect(before.length).toBe(readdirSync(dir).filter((f) => f.endsWith('.sql')).length);
    expect(migrate()).not.toContain('applied');
  });
  it('creates the table locked in an empty database', async () => {
    await sql`drop table wsted_migrations`;
    migrate();
    expect(await unlocked()).toEqual([]);
  });
  it('gives the public role no rows, and refuses its writes, in every table', async () => {
    const tables = (await sql`select tablename from pg_tables where schemaname = 'public'`).map((r) => r.tablename as string);
    expect(tables).toContain('wsted_migrations');
    for (const t of tables) {
      await sql.begin(async (tx) => {
        await tx`set local role anon`;
        expect(await tx`select * from ${tx(t)}`, t).toHaveLength(0);
        expect((await tx`delete from ${tx(t)}`).count, t).toBe(0);
      });
    }
    await expect(sql.begin(async (tx) => { await tx`set local role anon`; await tx`insert into wsted_migrations (name) values ('x')`; })).rejects.toThrow(/row-level security/);
    expect((await sql`select count(*)::int as n from wsted_migrations`)[0].n).toBeGreaterThan(0);
  });
});
