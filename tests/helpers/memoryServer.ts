// The shared build's server with its database swapped for an in-memory one, so route tests never reach a network.
// Use: vi.mock('@/lib/server/PgDocDb', () => import('../helpers/memoryServer')) before importing the route.
import 'fake-indexeddb/auto';
import type { DocDb } from '@/lib/data/docdb';
import type { Photo } from '@/lib/data/types';
import { WstedDB } from '@/lib/data/LocalStore';

export const memory = {
  dexie: new WstedDB(`server-${Math.random()}`),
  meta: new Map<string, string>(),
  files: new Map<string, Blob>(),
  /** When each file was stored; a test can move one into the past. */
  storedAt: new Map<string, string>(),
};

export const CREW_FILES = 'crew/';

/** Stands in for the Postgres class; same public methods as the ones lib/server uses. */
export class PgDocDb {
  readonly db = memory.dexie as unknown as DocDb;
  async storePhoto(p: Photo): Promise<Photo> {
    if (!p.blob) return p;
    const { blob, ...rest } = p;
    const path = `${p.byCrew ? CREW_FILES : ''}${p.tagId ?? p.dropoffId}/${p.id}.jpg`;
    memory.files.set(path, blob);
    memory.storedAt.set(path, new Date().toISOString());
    return { ...rest, path } as Photo;
  }
  async removePhotoFiles(photos: Photo[]) {
    for (const p of photos as (Photo & { path?: string })[]) if (p.path) memory.files.delete(p.path);
  }
  async deleteFilesBefore(cutoff: string, crewCutoff: string) {
    const old = [...memory.files.keys()].filter((path) => (memory.storedAt.get(path) ?? '') < (path.startsWith(CREW_FILES) ? crewCutoff : cutoff));
    old.forEach((path) => memory.files.delete(path));
    return old.length;
  }
  async deletePhotosBefore(cutoff: string, crewCutoff: string) {
    const old = (await memory.dexie.photos.toArray()).filter((p) => p.takenAt < (p.byCrew ? crewCutoff : cutoff)) as (Photo & { path?: string })[];
    old.forEach((p) => { if (p.path) memory.files.delete(p.path); });
    await memory.dexie.photos.bulkDelete(old.map((p) => p.id));
    return old.length;
  }
  async dropRepeatedOverdueAlerts() {}
  async claimJobSlot(key: string, everyMs: number) {
    if (Number(memory.meta.get(key) ?? 0) >= Date.now() - everyMs) return false;
    memory.meta.set(key, String(Date.now()));
    return true;
  }
  async countTry(key: string, windowMs: number) {
    const [n, since] = (memory.meta.get(key) ?? '0:0').split(':').map(Number);
    const next = since < Date.now() - windowMs ? [1, Date.now()] : [n + 1, since];
    memory.meta.set(key, next.join(':'));
    return next[0];
  }
  async forgetTries(key: string) { memory.meta.delete(key); }
  async forgetOldTries(windowMs: number) {
    for (const [k, v] of memory.meta) if (k.includes('_tries:') && Number(v.split(':')[1]) < Date.now() - windowMs) memory.meta.delete(k);
  }
}

export async function emptyMemory() {
  await Promise.all(memory.dexie.tables.map((t) => t.clear()));
  memory.meta.clear();
  memory.files.clear();
  memory.storedAt.clear();
}

/** Everything stored, for "nothing changed" checks. */
export async function snapshot() {
  const tables = await Promise.all(memory.dexie.tables.map(async (t) => [t.name, await t.toArray()] as const));
  return JSON.stringify(tables);
}
