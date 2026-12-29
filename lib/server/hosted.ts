// Server only. Wires the shared (Supabase) build: one Postgres connection pool, photo files in Supabase Storage,
// live updates through Supabase Realtime, and who-is-calling from the device token each phone keeps.
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CoreStore } from '@/lib/data/CoreStore';
import type { ChangeMessage } from '@/lib/data/DataStore';
import type { Profile } from '@/lib/data/types';
import { DataError } from '@/lib/data/errors';
import { RULES } from '@/lib/rules/config';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { DEMO_MODE } from '@/lib/ui/demo';
import { SHOW_CREW } from '@/lib/ui/features';
import { CREW_FILES, PgDocDb, type PhotoFiles } from './PgDocDb';

export const PASSCODE_REQUIRED = 'Crew and admin views need the team passcode';

export const PHOTO_BUCKET = 'wsted-photos';
/** The team's own photos for testing the photo check. The daily clean-up only ever looks in PHOTO_BUCKET. */
export const TRAINING_BUCKET = 'wsted-training';
export const REALTIME_TOPIC = 'wsted';
const JOBS_EVERY_MS = 2 * 60_000;
const HOUR_MS = 60 * 60_000;
/** The schedule runs every 15 minutes. If it has not run for this long, app traffic does the jobs instead. */
const SCHEDULE_LATE_MS = 25 * 60_000;
const LOOK_EVERY_MS = 5 * 60_000;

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

function storageFiles(bucket: string): PhotoFiles {
  let bucketReady = false;
  const ensureBucket = async () => {
    if (bucketReady) return;
    const { data } = await supa().storage.getBucket(bucket);
    if (!data) await supa().storage.createBucket(bucket, { public: false, fileSizeLimit: 5 * 1024 * 1024, allowedMimeTypes: ['image/jpeg'] });
    bucketReady = true;
  };
  return {
    async put(path, blob) {
      await ensureBucket();
      const { error } = await supa().storage.from(bucket).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: true });
      if (error) throw new Error(`Photo upload failed: ${error.message}`);
    },
    async signedUrl(path) {
      const { data, error } = await supa().storage.from(bucket).createSignedUrl(path, 10 * 60);
      if (error || !data) return '';
      return data.signedUrl;
    },
    async remove(paths) {
      if (!paths.length) return;
      const { error } = await supa().storage.from(bucket).remove(paths);
      if (error) throw new Error(`Photo delete failed: ${error.message}`);
    },
    async storedBefore(cutoff, limit, crew) {
      // Reading Supabase's own list of files is fine; files are only ever deleted through its storage service, above.
      const rows = await pool!<{ name: string }[]>`
        select name from storage.objects where bucket_id = ${bucket} and created_at < ${cutoff} and starts_with(name, ${CREW_FILES}) = ${crew} order by created_at limit ${limit}`;
      return rows.map((r) => r.name);
    },
  };
}

export function hostedDb(): PgDocDb {
  if (!docs) {
    const local = /127\.0\.0\.1|localhost/.test(env.db!);
    // Transaction-mode poolers do not support prepared statements.
    pool = postgres(env.db!, { max: 3, prepare: false, ssl: local ? false : 'require', idle_timeout: 20, onnotice: () => {} });
    docs = new PgDocDb(pool, storageFiles(PHOTO_BUCKET));
  }
  return docs;
}

/** Sends changes to every open screen through Supabase Realtime (broadcast; no data, just "this changed").
 * The channel is private: phones may listen, and only this server's key may send (migration 20261224000001). */
export async function broadcast(messages: ChangeMessage[]) {
  if (!messages.length) return;
  const unique = [...new Map(messages.map((m) => [`${m.channel}:${m.id ?? ''}`, m])).values()];
  try {
    const res = await fetch(`${env.url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: env.secret!, Authorization: `Bearer ${env.secret}` },
      body: JSON.stringify({ messages: unique.map((payload) => ({ topic: REALTIME_TOPIC, event: 'change', payload, private: true })) }),
    });
    if (!res.ok) console.error('[wsted] live update failed', res.status);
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

/** Vercel's name for where this build runs. Only its previews and a developer's own copy are test builds. */
export const isTestBuild = (where: string | undefined) => where === 'preview' || where === 'development';

export interface Caller {
  store: CoreStore;
  own: Profile;
  /** Changes made during this request, to broadcast once it is done. */
  changes: ChangeMessage[];
}

/** A store for the server itself, with no one signed in. */
function systemStore() {
  const changes: ChangeMessage[] = [];
  const store = new CoreStore({
    db: hostedDb().db,
    session: { get: () => null, set: () => {} },
    broadcast: (m) => { changes.push(m); },
  });
  return { store, changes };
}

/**
 * Builds the store for one request. The caller is their own resident account, unless the tab has picked the admin
 * account (or a crew demo account, see pickActor; or `crewId`, a crew member whose code this phone has entered) and `team` says this phone has entered the team passcode. Without it the caller is a resident, even if their own account was a volunteer before.
 */
export async function callerStore(deviceToken: string, actingAs: string | null, team: boolean, crewId: string | null = null): Promise<Caller> {
  const asCrew = !!crewId && actingAs === crewId;
  const db = hostedDb();
  const changes: ChangeMessage[] = [];
  let actor: string | null = null;
  const store = new CoreStore({
    db: db.db,
    session: { get: () => actor, set: (id) => { actor = id; } },
    broadcast: (m) => { if (m.channel !== 'session') changes.push(m); },
    keepLiveOnReset: true,
    // Phones strip EXIF and resize before upload; the server checks, so a modified phone cannot send location.
    sanitizePhoto: checkPhoto,
    storePhoto: (p) => db.storePhoto(p),
    removePhotoFiles: (ps) => db.removePhotoFiles(ps),
    trainingFiles: storageFiles(TRAINING_BUCKET),
    residentOnly: !team && !asCrew,
    // Previews share the live database, so nothing sent from one may count as real waste.
    testBuild: isTestBuild(process.env.VERCEL_ENV),
    photoRequired: true,
  });

  const id = ownProfileId(deviceToken);
  const known = await db.db.profiles.get(id);
  // Only a phone we have not seen can be the first ever request, the one that loads the demo data.
  if (!known && (await db.db.profiles.count()) === 0) await store.resetDemo();
  const saved = known ?? await ensureOwnProfile(db, id);
  const own: Profile = team ? saved : { ...saved, role: 'resident' };
  const other = actingAs && actingAs !== own.id ? await db.db.profiles.get(actingAs) : undefined;
  actor = asCrew ? crewId : pickActor(own, other, DEMO_MODE && SHOW_CREW, team).id;
  return { store, own, changes };
}

/**
 * Who a request acts as: the phone's own account, or, on a phone that has entered the team passcode, the shared admin
 * account. Crew and volunteer demo accounts need `crewDemo` as well: demo mode on and the crew side not parked.
 * Never another person's real account (live), whatever role it has.
 */
export function pickActor(own: Profile, requested: Profile | undefined, crewDemo: boolean, team: boolean): Profile {
  if (!requested || !team || requested.live || requested.role === 'resident') return own;
  if (requested.role !== 'admin' && !crewDemo) return own;
  return requested;
}

const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
// Metadata blocks kept: JFIF (APP0), colour profile (APP2), Adobe colour transform (APP14). Everything else
// before the image data (EXIF with GPS in APP1, IPTC in APP13, comments) is dropped.
const KEEP_MARKERS = new Set([0xe0, 0xe2, 0xee]);

/**
 * Makes sure a stored photo carries no location: accepts a JPEG and removes its metadata blocks, keeping the
 * pixels. Phones already re-encode photos before upload; this catches any that still carry EXIF (iPhones add
 * a small EXIF block to canvas output) and any modified client.
 */
export async function checkPhoto(b: Blob): Promise<Blob> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  if (bytes.length > MAX_PHOTO_BYTES) throw new DataError('bad_photo', 'Photo too large');
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new DataError('bad_photo', 'Photos must be JPEG');
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let i = 2;
  while (i + 3 < bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda) break; // image data starts here
    const end = i + 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
    if (end > bytes.length) throw new DataError('bad_photo', 'Photo file is damaged');
    const isMetadata = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata || KEEP_MARKERS.has(marker)) parts.push(bytes.subarray(i, end));
    i = end;
  }
  parts.push(bytes.subarray(i));
  return new Blob(parts as BlobPart[], { type: 'image/jpeg' });
}

/** signInAs in the shared build: the admin account, crew demo accounts while they are on; anything resident means "me". */
export async function resolveSignIn(caller: Caller, target: string, team: boolean, crewId: string | null = null): Promise<Profile> {
  if (target === DEMO_ACCOUNTS.resident || target === caller.own.id) return caller.own;
  if (crewId && target === crewId) return (await hostedDb().db.profiles.get(crewId)) ?? caller.own;
  if (!team) throw new DataError('passcode_required', PASSCODE_REQUIRED);
  const p = await hostedDb().db.profiles.get(target);
  if (!p) throw new DataError('not_found', 'No such account');
  if (p.role === 'resident') return caller.own;
  if (p.live) throw new DataError('forbidden', 'That is someone else’s account');
  if (p.role !== 'admin' && !(DEMO_MODE && SHOW_CREW)) throw new DataError('forbidden', 'Crew accounts are off');
  return p;
}

/**
 * The background jobs: photo clean-up (1 day, 30 for the crew's), overdue alerts, expired claims. The schedule in vercel.json starts them
 * (app/api/jobs, every 15 minutes, whether or not anyone is using the app); see runLateJobs for when it does not.
 * One job failing never stops the others; `failed` names the ones that did. `claimed`: the caller holds the slot already.
 */
export async function runJobs(store: CoreStore, claimed = false) {
  const db = hostedDb();
  // Photos are kept this long, then deleted; the tag, its times and its place stay. The crew's are kept longer.
  const before = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const [cutoff, crewCutoff] = [before(RULES.photoKeepMinutes), before(RULES.crewPhotoKeepMinutes)];
  const done = { photosDeleted: 0, strayFilesDeleted: 0, overdueAlerts: 0, claimsReleased: 0, failed: [] as string[] };
  const job = async (name: string, fn: () => Promise<void>) => {
    try { await fn(); } catch (e) { done.failed.push(name); console.error(`[wsted] job failed: ${name}`, e); }
  };
  // Photos first and every time: deleting twice is harmless, and the 1-day promise should not wait on the other jobs.
  await job('photos', async () => { done.photosDeleted = await db.deletePhotosBefore(cutoff, crewCutoff); });
  // The rest at most every couple of minutes, one caller at a time, so nobody is alerted twice.
  let mine = claimed;
  if (!claimed) await job('slot', async () => { mine = await db.claimJobSlot('jobs_at', JOBS_EVERY_MS); });
  if (!mine) return done;
  // Then any file that is past its time but has no row, so the line above could not know about it.
  await job('files', async () => { done.strayFilesDeleted = await db.deleteFilesBefore(cutoff, crewCutoff); });
  await job('overdue', async () => { done.overdueAlerts = await store.runOverdueScan(); });
  await job('claims', async () => { done.claimsReleased = await store.runClaimExpiry(); });
  await job('tries', () => db.forgetOldTries(HOUR_MS));
  await job('repeats', () => db.dropRepeatedOverdueAlerts());
  return done;
}

let nextLook = 0;
/**
 * The safety net behind the schedule: photos must go within a day even if it stops. Asks the database at most every
 * few minutes from each running server, and does nothing while the schedule is on time.
 */
export async function runLateJobs(store: CoreStore) {
  if (Date.now() < nextLook) return;
  nextLook = Date.now() + LOOK_EVERY_MS;
  if (await hostedDb().claimJobSlot('jobs_at', SCHEDULE_LATE_MS)) await runJobs(store, true);
}

/** The scheduled run: nobody is signed in, and changes still go out to every open screen. */
export async function runScheduledJobs() {
  const { store, changes } = systemStore();
  const done = await runJobs(store);
  await broadcast(changes);
  return done;
}
