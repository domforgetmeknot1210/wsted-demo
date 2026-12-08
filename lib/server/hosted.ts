// Server only. Wires the shared (Supabase) build: one Postgres connection pool, photo files in Supabase Storage,
// live updates through Supabase Realtime, and who-is-calling from the device token each phone keeps.
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CoreStore } from '@/lib/data/CoreStore';
import type { ChangeMessage } from '@/lib/data/DataStore';
import type { Profile } from '@/lib/data/types';
import { DataError } from '@/lib/data/errors';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { DEMO_MODE } from '@/lib/ui/demo';
import { PgDocDb, type PhotoFiles } from './PgDocDb';

export const PHOTO_BUCKET = 'wsted-photos';
export const REALTIME_TOPIC = 'wsted';
/** Real street photos are kept this long, then deleted (the tag, time and place stay). */
export const PHOTO_KEEP_MINUTES = 24 * 60;
const JOBS_EVERY_MS = 2 * 60_000;

// Names the Vercel Supabase integration sets, with the newer key names as fallbacks.
const env = {
  url: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
  secret: process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY,
  db: process.env.POSTGRES_URL ?? process.env.DATABASE_URL,
};

let pool: postgres.Sql | null = null;
let admin: SupabaseClient | null = null;
let docs: PgDocDb | null = null;

export function hostedConfigured(): boolean {
  return !!(env.url && env.secret && env.db);
}

function supa(): SupabaseClient {
  if (!admin) admin = createClient(env.url!, env.secret!, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

function storageFiles(): PhotoFiles {
  let bucketReady = false;
  const ensureBucket = async () => {
    if (bucketReady) return;
    const { data } = await supa().storage.getBucket(PHOTO_BUCKET);
    if (!data) await supa().storage.createBucket(PHOTO_BUCKET, { public: false, fileSizeLimit: 5 * 1024 * 1024 });
    bucketReady = true;
  };
  return {
    async put(path, blob) {
      await ensureBucket();
      const { error } = await supa().storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: true });
      if (error) throw new Error(`Photo upload failed: ${error.message}`);
    },
    async signedUrl(path) {
      const { data, error } = await supa().storage.from(PHOTO_BUCKET).createSignedUrl(path, 10 * 60);
      if (error || !data) return '';
      return data.signedUrl;
    },
    async remove(paths) {
      if (paths.length) await supa().storage.from(PHOTO_BUCKET).remove(paths);
    },
  };
}

export function hostedDb(): PgDocDb {
  if (!docs) {
    const local = /127\.0\.0\.1|localhost/.test(env.db!);
    // Transaction-mode poolers do not support prepared statements.
    pool = postgres(env.db!, { max: 3, prepare: false, ssl: local ? false : 'require', idle_timeout: 20, onnotice: () => {} });
    docs = new PgDocDb(pool, storageFiles());
  }
  return docs;
}

/** Sends changes to every open screen through Supabase Realtime (broadcast; no data, just "this changed"). */
export async function broadcast(messages: ChangeMessage[]) {
  if (!messages.length) return;
  const unique = [...new Map(messages.map((m) => [`${m.channel}:${m.id ?? ''}`, m])).values()];
  try {
    await fetch(`${env.url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: env.secret!, Authorization: `Bearer ${env.secret}` },
      body: JSON.stringify({ messages: unique.map((payload) => ({ topic: REALTIME_TOPIC, event: 'change', payload, private: false })) }),
    });
  } catch {
    // Live updates are best-effort; screens also refresh on their own actions.
  }
}

/** Each phone's own resident account: a stable id from its device token, created on first use. */
export function ownProfileId(deviceToken: string): string {
  return `res-${createHash('sha256').update(deviceToken).digest('hex').slice(0, 10)}`;
}

async function ensureOwnProfile(db: PgDocDb, id: string): Promise<Profile> {
  const found = await db.db.profiles.get(id);
  if (found) return found;
  const p: Profile = { id, role: 'resident', displayName: `Neighbor ${id.slice(4, 8).toUpperCase()}`, reportCount: 0, live: true };
  await db.db.profiles.put(p);
  return p;
}

export interface Caller {
  store: CoreStore;
  own: Profile;
  /** Changes made during this request, to broadcast once it is done. */
  changes: ChangeMessage[];
}

/**
 * Builds the store for one request. The caller is their own resident account, unless the tab has picked a
 * crew or admin demo account in the role switcher (demo mode only).
 */
export async function callerStore(deviceToken: string, actingAs: string | null): Promise<Caller> {
  const db = hostedDb();
  const changes: ChangeMessage[] = [];
  let actor: string | null = null;
  const store = new CoreStore({
    db: db.db,
    session: { get: () => actor, set: (id) => { actor = id; } },
    broadcast: (m) => { if (m.channel !== 'session') changes.push(m); },
    keepLiveOnReset: true,
    // Photos arrive already sanitised by the phone (EXIF stripped, resized) before upload.
    sanitizePhoto: async (b) => b,
  });

  if ((await db.db.profiles.count()) === 0) await store.resetDemo(); // first ever request: load the demo data

  const own = await ensureOwnProfile(db, ownProfileId(deviceToken));
  actor = own.id;
  if (actingAs && actingAs !== own.id) {
    const other = await db.db.profiles.get(actingAs);
    if (other && other.role !== 'resident' && DEMO_MODE) actor = other.id;
  }
  return { store, own, changes };
}

/** signInAs in the shared build: crew and admin demo accounts in demo mode; anything resident means "me". */
export async function resolveSignIn(caller: Caller, target: string): Promise<Profile> {
  if (target === DEMO_ACCOUNTS.resident || target === caller.own.id) return caller.own;
  const p = await hostedDb().db.profiles.get(target);
  if (!p) throw new DataError('not_found', 'No such account');
  if (p.role === 'resident') return caller.own;
  if (!DEMO_MODE) throw new DataError('forbidden', 'Demo accounts are off');
  return p;
}

/** Overdue alerts, expired claims and the 1-day photo clean-up, at most every couple of minutes. */
export async function runJobsIfDue(store: CoreStore) {
  const db = hostedDb();
  const last = Number((await db.getMeta('jobs_at')) ?? 0);
  if (Date.now() - last < JOBS_EVERY_MS) return;
  await db.setMeta('jobs_at', String(Date.now()));
  await store.runOverdueScan();
  await store.runClaimExpiry();
  await db.deletePhotosBefore(new Date(Date.now() - PHOTO_KEEP_MINUTES * 60_000).toISOString());
}
