// Shared build, phone side: every DataStore call goes to /api/store, where the same logic runs over Postgres.
// Photos are cleaned (EXIF stripped, resized) on the phone before upload. Live updates arrive through
// Supabase Realtime, so a report on one phone shows up on every other screen within a second or two.
import type { Channel, ChangeMessage, DataStore } from './DataStore';
import type { Photo, Profile, TrainingPhoto } from './types';
import { DataError, type DataErrorCode } from './errors';
import { encodeArgs, REMOTE_METHODS, type RemoteMethod } from './wire';

const DEVICE_KEY = 'wsted.device';
const ACTOR_KEY = 'wsted.actor';
const TOPIC = 'wsted';
const SIGNED_OUT = '-';
/** Away for less than this, a phone normally keeps its live connection, so nothing was missed. */
const AWAY_MS = 30_000;
const LIB_RETRY_MS = 5_000;

export interface RemoteStoreOptions {
  supabaseUrl: string;
  supabaseKey: string;
  sanitizePhoto: (b: Blob) => Promise<Blob>;
  endpoint?: string;
}

function deviceToken(): string {
  let t = localStorage.getItem(DEVICE_KEY);
  if (!t) { t = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, t); }
  return t;
}

// The class gets every DataStore method from REMOTE_METHODS at runtime; this tells TypeScript so.
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
export interface RemoteStore extends DataStore {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class RemoteStore {
  private listeners = new Set<(m: ChangeMessage) => void>();
  private watching = false;
  private opts: RemoteStoreOptions;

  constructor(opts: RemoteStoreOptions) {
    this.opts = opts;
    for (const m of REMOTE_METHODS) {
      if (m in RemoteStore.prototype) continue;
      (this as unknown as Record<string, unknown>)[m] = (...args: unknown[]) => this.call(m, args);
    }
  }

  private get actor(): string | null { const v = sessionStorage.getItem(ACTOR_KEY); return v === SIGNED_OUT ? null : v; }
  private set actor(id: string | null) { if (id) sessionStorage.setItem(ACTOR_KEY, id); else sessionStorage.removeItem(ACTOR_KEY); }

  private async call<T>(method: RemoteMethod, args: unknown[]): Promise<T> {
    const body = JSON.stringify({ method, args: await encodeArgs(args, this.opts.sanitizePhoto) });
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'x-wsted-device': deviceToken() };
    if (this.actor) headers['x-wsted-as'] = this.actor;
    let res: Response;
    try {
      res = await fetch(this.opts.endpoint ?? '/api/store', { method: 'POST', headers, body });
    } catch {
      throw new DataError('offline', 'No connection. Check your signal and try again.');
    }
    // 503 is an answer (the database is not connected). Any other 5xx, or something that is not ours, is a failure.
    const json = await res.json().catch(() => null);
    if (!json || (res.status >= 500 && res.status !== 503)) throw new DataError('server_error', 'Something went wrong on our side. Try again in a moment.');
    if (!json.ok) throw new DataError((json.code ?? 'not_implemented') as DataErrorCode, json.message, json.detail);
    // Our own change: tell this tab right away (other screens hear it through Realtime).
    if (!/^(list|get|whoami|check|metrics|heatmap|export|neighborhood|team|unlock|.*Training)/.test(method)) this.soon({ channel: 'tags' });
    return json.result as T;
  }

  private deliver(m: ChangeMessage) { this.listeners.forEach((l) => l(m)); }

  // Changes arrive in bursts (our own write, then its echo through Realtime, often several channels at once).
  // Screens reload on each message, so collect a burst and pass each channel on once.
  private pending = new Map<string, ChangeMessage>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private soon(m: ChangeMessage) {
    this.pending.set(m.channel, m);
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      const batch = [...this.pending.values()];
      this.pending.clear(); this.flushTimer = null;
      batch.forEach((x) => this.deliver(x));
    }, 250);
  }

  // ---------- session: per tab, like the browser build ----------

  /** Shared build: a tab that has not picked a demo account is this phone's own resident account. */
  async whoami(): Promise<Profile | null> {
    if (this.signedOut) return null;
    return this.call<Profile>('whoami', []);
  }

  private get signedOut(): boolean { return sessionStorage.getItem(ACTOR_KEY) === SIGNED_OUT; }

  async signInAs(userId: string): Promise<Profile> {
    const p = await this.call<Profile>('signInAs', [userId]);
    this.actor = p.id;
    this.deliver({ channel: 'session', id: p.id });
    return p;
  }

  async signOut(): Promise<void> {
    sessionStorage.setItem(ACTOR_KEY, SIGNED_OUT);
    this.deliver({ channel: 'session' });
  }

  /** Back to this phone's own resident account, in this tab and on the server. */
  async lockTeam(): Promise<void> {
    await this.call<void>('lockTeam', []);
    this.actor = null;
    this.deliver({ channel: 'session' });
  }

  async enterCrewCode(code: string): Promise<Profile> {
    const p = await this.call<Profile>('enterCrewCode', [code]);
    this.actor = p.id;
    this.deliver({ channel: 'session', id: p.id });
    return p;
  }

  async leaveCrew(): Promise<void> {
    await this.call<void>('leaveCrew', []);
    this.actor = null;
    this.deliver({ channel: 'session' });
  }

  // ---------- photos come back as links; screens get Blobs as before ----------

  async listPhotos(ref: { tagId?: string; dropoffId?: string }): Promise<Photo[]> {
    const photos = await this.call<Photo[]>('listPhotos', [ref]);
    return Promise.all(photos.map(async (p) => {
      if (!p.url) return p;
      try { return { ...p, blob: await (await fetch(p.url)).blob() }; } catch { return p; }
    }));
  }

  async getTrainingPhotos(id: string): Promise<TrainingPhoto[]> {
    const photos = await this.call<TrainingPhoto[]>('getTrainingPhotos', [id]);
    return Promise.all(photos.map(async (p) => {
      const res = await fetch(p.url!).catch(() => null);
      if (!res?.ok) throw new DataError('server_error', 'A photo could not be opened'); // never a download with one missing
      return { shot: p.shot, blob: await res.blob() };
    }));
  }

  // ---------- live updates ----------

  subscribe(channel: Channel, handler: (m: ChangeMessage) => void): () => void {
    const l = (m: ChangeMessage) => {
      if (channel === 'all' || m.channel === channel) handler(m);
    };
    this.listeners.add(l);
    this.connect();
    return () => { this.listeners.delete(l); };
  }

  private connect() {
    if (this.watching) return;
    this.watching = true;
    void this.listen();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.awaySince = Date.now(); return; }
      if (this.awaySince !== null && Date.now() - this.awaySince >= AWAY_MS) this.catchUp();
      this.awaySince = null;
    });
  }

  /** The live-update library is large and nothing on screen waits for it, so it loads after the screen has started. */
  private async listen() {
    let lib: typeof import('@supabase/supabase-js');
    try { lib = await import('@supabase/supabase-js'); } catch {
      this.dropped = true; // no signal: once it does connect, the screens catch up
      setTimeout(() => { void this.listen(); }, LIB_RETRY_MS);
      return;
    }
    lib.createClient(this.opts.supabaseUrl, this.opts.supabaseKey, { auth: { persistSession: false } })
      .channel(TOPIC, { config: { private: true } }) // only the server can send on it
      .on('broadcast', { event: 'change' }, ({ payload }) => this.soon(payload as ChangeMessage))
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') { this.dropped = true; return; }
        if (this.dropped) this.catchUp();
        this.dropped = false;
      });
  }

  // A sleeping phone or a lost signal misses live updates, and nobody sends them again.
  private dropped = false;
  private awaySince: number | null = null;
  /** Tells every screen that what it shows may have changed. */
  private catchUp() {
    (['tags', 'dropoffs', 'zones', 'notifications', 'feedback'] as const).forEach((channel) => this.soon({ channel }));
  }
}
