// Picks the data build. Screens import getStore() and nothing below it.
// - local: everything stays in this browser (IndexedDB). Works offline; the default without Supabase.
// - supabase: the shared build. One database for every phone, live updates, photos in private storage.
import type { DataStore } from './DataStore';
import { LocalStore, type LocalStoreOptions } from './LocalStore';
import { RemoteStore } from './RemoteStore';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { PHOTO_CHECK_SAMPLES } from '@/lib/ui/features';
import { sanitizePhoto } from '@/lib/media/sanitizePhoto';

// Literal reads so the bundler inlines them in the browser build.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** 'supabase' when asked for, or when Supabase is connected and nothing says otherwise. */
export const DATA_KIND: 'local' | 'supabase' =
  process.env.NEXT_PUBLIC_DATA === 'supabase' || (process.env.NEXT_PUBLIC_DATA !== 'local' && !!SUPABASE_URL && !!SUPABASE_KEY)
    ? 'supabase' : 'local';

/**
 * The browser build has no server to fill it, so the first visit loads the sample data. A new tab starts as the resident
 * in that same step: signing in later could undo someone pressing the admin lock in the meantime.
 */
class BrowserStore extends LocalStore {
  private filled: Promise<void> | null = null;
  private fill() {
    this.filled ??= (async () => {
      if ((await this.db.profiles.count()) === 0) {
        try { await this.resetDemo(); } catch (e) {
          if ((await this.db.profiles.count()) === 0) throw e; // otherwise another tab was first
        }
      }
      if (PHOTO_CHECK_SAMPLES) await this.addSamples();
      if (!(await super.whoami())) await super.signInAs(DEMO_ACCOUNTS.resident);
    })().catch((e) => { this.filled = null; throw e; });
    return this.filled;
  }
  /** Spots with a photo to check, once per browser. Test spots go on the map, because every one of these is a test. */
  private async addSamples() {
    const { photoSamples, SAMPLES, sampleTagId } = await import('@/lib/seed/photoSamples');
    const { tags, events } = photoSamples(this.now());
    if (await this.db.tags.get(tags[0].id)) return;
    const photos = await Promise.all(SAMPLES.map(async (s) => ({ s, blob: await (await fetch(`/samples/${s.id}.webp`)).blob() })));
    await this.db.transaction('rw', [this.db.tags, this.db.events, this.db.photos, this.db.settings], async () => {
      if (await this.db.tags.get(tags[0].id)) return; // another tab was first
      await this.db.tags.bulkAdd(tags);
      await this.db.events.bulkAdd(events);
      await this.db.photos.bulkAdd(photos.map(({ s, blob }) => {
        const t = tags.find((x) => x.id === sampleTagId(s.id))!;
        return { id: `ph_${t.id}`, tagId: t.id, kind: 'before' as const, blob, point: t.point, takenAt: t.createdAt };
      }));
      await this.db.settings.put({ id: 'map', showTests: true, changedAt: this.now(), changedBy: DEMO_ACCOUNTS.admin });
    });
  }
  async resetDemo() { await super.resetDemo(); if (PHOTO_CHECK_SAMPLES) await this.addSamples(); }
  async whoami() { await this.fill(); return super.whoami(); }
  async signInAs(userId: string) { await this.fill(); return super.signInAs(userId); }
  // What a resident can send before the first sign-in is done: it waits instead of failing with "This account can't do that".
  async createTag(...a: Parameters<LocalStore['createTag']>) { await this.fill(); return super.createTag(...a); }
  async confirmDuplicate(tagId: string) { await this.fill(); return super.confirmDuplicate(tagId); }
  async listMyReports() { await this.fill(); return super.listMyReports(); }
  async acceptTerms(version: string) { await this.fill(); return super.acceptTerms(version); }
  async sendFeedback(...a: Parameters<LocalStore['sendFeedback']>) { await this.fill(); return super.sendFeedback(...a); }
}

/** Loaded only when used, so the live app never downloads the samples. */
const SAMPLE_CHECKS: LocalStoreOptions = {
  photoChecker: async (t) => (await import('@/lib/seed/photoSamples')).sampleAnswer(t),
  addressGuess: async (t) => (await import('@/lib/seed/photoSamples')).sampleAddress(t),
  samplesOnly: true,
};

let store: DataStore | null = null;

export function getStore(): DataStore {
  if (store) return store;
  if (DATA_KIND === 'supabase') {
    if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error('NEXT_PUBLIC_DATA=supabase needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY');
    store = new RemoteStore({ supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY, sanitizePhoto });
  } else {
    store = new BrowserStore({ sanitizePhoto, ...(PHOTO_CHECK_SAMPLES ? SAMPLE_CHECKS : {}) });
  }
  return store;
}

export { DEMO_MODE } from '@/lib/ui/demo';
export type { DataStore } from './DataStore';
