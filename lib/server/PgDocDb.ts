// Server only. The DocDb slice over Postgres (Supabase), so CoreStore's logic runs unchanged on the server.
// Every write transaction takes one advisory lock, so writers run one at a time: the same guarantee IndexedDB
// gives the browser build. Demo traffic is small; this keeps the rules simple and correct.
import { AsyncLocalStorage } from 'node:async_hooks';
import type postgres from 'postgres';
import type { DocCollection, DocDb, DocTable, DocWhere } from '@/lib/data/docdb';
import type { Photo } from '@/lib/data/types';
import { DataError } from '@/lib/data/errors';

type Sql = postgres.Sql;
type Row = { id: string };

/** Where photo files live (Supabase Storage in the hosted build, memory in tests). */
export interface PhotoFiles {
  put(path: string, blob: Blob): Promise<void>;
  signedUrl(path: string): Promise<string>;
  remove(paths: string[]): Promise<void>;
  /** Paths of files stored before `cutoff` (ISO time), oldest first, up to `limit`: the crew's (under CREW_FILES), or all the others. */
  storedBefore(cutoff: string, limit: number, crew: boolean): Promise<string[]>;
}

const TABLES = {
  profiles: 'wsted_profiles',
  zones: 'wsted_zones',
  tags: 'wsted_tags',
  dropoffs: 'wsted_dropoffs',
  dropoffLogs: 'wsted_dropoff_logs',
  events: 'wsted_events',
  photos: 'wsted_photos',
  notifications: 'wsted_notifications',
  feedback: 'wsted_feedback',
  settings: 'wsted_settings',
  training: 'wsted_training',
} as const;

/** The crew's photos are kept longer, so their files sit in a folder of their own. */
export const CREW_FILES = 'crew/';

const WRITE_LOCK = 4207; // any constant; all writers share it

export class PgDocDb {
  readonly db: DocDb;
  private tx = new AsyncLocalStorage<Sql>();

  constructor(private sql: Sql, private files: PhotoFiles) {
    const t = <T extends Row>(name: string, hooks?: Hooks<T>) => new PgTable<T>(this, name, hooks);
    this.db = {
      profiles: t(TABLES.profiles),
      zones: t(TABLES.zones),
      tags: t(TABLES.tags),
      dropoffs: t(TABLES.dropoffs),
      dropoffLogs: t(TABLES.dropoffLogs),
      events: t(TABLES.events),
      photos: t<Photo>(TABLES.photos, photoHooks(files)),
      notifications: t(TABLES.notifications),
      feedback: t(TABLES.feedback),
      settings: t(TABLES.settings),
      training: t(TABLES.training),
      transaction: <R>(_mode: 'rw', _tables: unknown, fn: () => Promise<R>) => this.transaction(fn),
    } as unknown as DocDb;
  }

  /** The connection to use: the open transaction if there is one. */
  q(): Sql { return this.tx.getStore() ?? this.sql; }

  private cleared: string[] = [];
  noteClearedFiles(paths: string[]) { this.cleared.push(...paths); }

  async transaction<R>(fn: () => Promise<R>): Promise<R> {
    if (this.tx.getStore()) return fn(); // already inside one
    const result = await (this.sql.begin(async (t) => {
      await t`select pg_advisory_xact_lock(${WRITE_LOCK})`;
      return this.tx.run(t as unknown as Sql, fn);
    }) as Promise<R>);
    await this.sweepClearedFiles();
    return result;
  }

  /** After a reset commits: delete files whose photo rows were not put back. */
  private async sweepClearedFiles() {
    if (!this.cleared.length) return;
    const paths = [...new Set(this.cleared)];
    this.cleared = [];
    const kept = new Set((await this.sql<{ path: string }[]>`
      select data->>'path' as path from wsted_photos where data->>'path' in ${this.sql(paths)}`).map((r) => r.path));
    const gone = paths.filter((p) => !kept.has(p));
    if (gone.length) await this.files.remove(gone);
  }

  /** Saves a photo's bytes to file storage now (outside any transaction); returns the record without them. */
  async storePhoto(p: Photo): Promise<Photo> {
    if (!p.blob) return p;
    const path = photoPath(p);
    await this.files.put(path, p.blob);
    const { blob: _b, url: _u, ...rest } = p; void _b; void _u;
    return { ...rest, path } as Photo;
  }

  /** Deletes the stored files of these photos; their rows are the caller's. */
  async removePhotoFiles(photos: Photo[]) {
    const paths = photos.map((p) => (p as Photo & { path?: string }).path).filter((p): p is string => !!p);
    if (paths.length) await this.files.remove(paths);
  }

  /**
   * Files older than `cutoff`, whether or not a row points to them: a report that failed halfway can leave one behind.
   * A run takes at most `limit` of each kind, and the next run takes the rest. The crew's files go by `crewCutoff`.
   */
  async deleteFilesBefore(cutoff: string, crewCutoff: string, limit = 500): Promise<number> {
    const paths = [...await this.files.storedBefore(cutoff, limit, false), ...await this.files.storedBefore(crewCutoff, limit, true)];
    if (paths.length) await this.files.remove(paths);
    return paths.length;
  }

  /** Photos older than `cutoff` (ISO time), or `crewCutoff` for the crew's: their files and rows are deleted; tags and events stay. */
  async deletePhotosBefore(cutoff: string, crewCutoff: string): Promise<number> {
    const old = await this.sql<{ id: string; path: string | null }[]>`
      select id, data->>'path' as path from wsted_photos 
      where data->>'takenAt' < case when data->>'byCrew' = 'true' then ${crewCutoff}::text else ${cutoff}::text end`;
    if (!old.length) return 0;
    const paths = old.map((r) => r.path).filter((p): p is string => !!p);
    if (paths.length) await this.files.remove(paths);
    await this.sql`delete from wsted_photos where id in ${this.sql(old.map((r) => r.id))}`;
    return old.length;
  }

  /**
   * An overdue tag alerts the same people again every 2 hours. Keeps the newest of those alerts per person and tag;
   * on a schedule the older repeats would otherwise pile up without end.
   */
  async dropRepeatedOverdueAlerts() {
    await this.sql`
      delete from wsted_notifications where id in (
        select id from (
          select id, row_number() over (partition by data->>'userId', data->>'tagId' order by data->>'at' desc, id desc) as n
          from wsted_notifications where data->>'type' = 'tag_overdue') repeats
        where n > 1)`;
  }

  /** True for exactly one caller per `everyMs`: an atomic check-and-set on a timestamp. */
  async claimJobSlot(key: string, everyMs: number): Promise<boolean> {
    const now = Date.now();
    const rows = await this.sql`
      insert into wsted_meta (key, value) values (${key}, ${String(now)})
      on conflict (key) do update set value = excluded.value
        where wsted_meta.value::bigint < ${now - everyMs}
      returning key`;
    return rows.length > 0;
  }

  async getMeta(key: string): Promise<string | null> {
    const [r] = await this.sql<{ value: string }[]>`select value from wsted_meta where key = ${key}`;
    return r?.value ?? null;
  }

  async setMeta(key: string, value: string) {
    await this.sql`insert into wsted_meta (key, value) values (${key}, ${value})
      on conflict (key) do update set value = excluded.value`;
  }

  /** Counts one try against `key` and returns the total in the current window. Atomic, so parallel tries all count. */
  async countTry(key: string, windowMs: number): Promise<number> {
    const now = Date.now();
    const [r] = await this.sql<{ n: number }[]>`
      insert into wsted_meta (key, value) values (${key}, ${`1:${now}`})
      on conflict (key) do update set value = case
        when split_part(wsted_meta.value, ':', 2)::bigint < ${now - windowMs} then ${`1:${now}`}
        else (split_part(wsted_meta.value, ':', 1)::int + 1) || ':' || split_part(wsted_meta.value, ':', 2) end
      returning split_part(value, ':', 1)::int as n`;
    return r.n;
  }

  async forgetTries(key: string) { await this.sql`delete from wsted_meta where key = ${key}`; }

  /** Deletes tries whose window is over, so no trace of a network address stays longer than it is needed. */
  async forgetOldTries(windowMs: number) {
    // "case" so that only these rows, whose value is count:start, are ever read as numbers.
    await this.sql`delete from wsted_meta where case when key like '%\\_tries:%'
      then split_part(value, ':', 2)::bigint < ${Date.now() - windowMs} else false end`;
  }

  /** Test helper: empty every table. */
  async truncateAll() {
    await this.sql.unsafe(`truncate ${Object.values(TABLES).join(', ')}, wsted_meta`);
  }
}

interface Hooks<T> {
  /** Before a table is cleared: file paths that may need deleting. */
  beforeClear?(rows: T[]): Promise<string[]>;
  /** Before a row is written: e.g. move a photo's bytes to file storage. */
  beforeWrite?(row: T): Promise<T>;
  /** After rows are read: e.g. add a signed link for a stored photo. */
  afterRead?(rows: T[]): Promise<T[]>;
}

const photoPath = (p: Photo) => `${p.byCrew ? CREW_FILES : ''}${p.tagId ?? p.dropoffId ?? 'misc'}/${p.id}.jpg`;

function photoHooks(files: PhotoFiles): Hooks<Photo> {
  return {
    async beforeWrite(p) {
      // Normally stored already (storePhoto); this is the fallback so bytes never land in the table.
      if (!p.blob) { const { url: _url, ...rest } = p; void _url; return rest as Photo; }
      const path = photoPath(p);
      await files.put(path, p.blob);
      const { blob: _b, url: _u, ...rest } = p; void _b; void _u;
      return { ...rest, path } as Photo;
    },
    async beforeClear(rows) {
      // Reset clears the photo table and puts back only the photos it keeps (same id and path), so remove
      // the files of the rest once the transaction has committed.
      return rows.map((r) => (r as Photo & { path?: string }).path).filter((x): x is string => !!x);
    },
    async afterRead(rows) {
      return Promise.all(rows.map(async (p) => {
        const path = (p as Photo & { path?: string }).path;
        return path ? { ...p, url: await files.signedUrl(path) } : p;
      }));
    },
  };
}

class PgTable<T extends Row> implements DocTable<T> {
  constructor(private owner: PgDocDb, private name: string, private hooks: Hooks<T> = {}) {}

  private get sql() { return this.owner.q(); }
  private async out(rows: { data: T }[]): Promise<T[]> {
    const plain = rows.map((r) => r.data);
    return this.hooks.afterRead ? this.hooks.afterRead(plain) : plain;
  }
  private async in(row: T): Promise<T> { return this.hooks.beforeWrite ? this.hooks.beforeWrite(row) : row; }
  // postgres.js takes JSON values through sql.json; a cast keeps the generic row type out of its typings.
  private json(row: T) { return this.sql.json(row as unknown as postgres.JSONValue); }

  async get(id: string) {
    const rows = await this.sql<{ data: T }[]>`select data from ${this.sql(this.name)} where id = ${id}`;
    return (await this.out(rows))[0];
  }

  async add(row: T) {
    const r = await this.in(row);
    try {
      await this.sql`insert into ${this.sql(this.name)} (id, data) values (${r.id}, ${this.json(r)})`;
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new DataError('conflict', `Already exists: ${r.id}`);
      throw e;
    }
    return r.id;
  }

  async bulkAdd(rows: T[]) {
    if (!rows.length) return;
    const ready = await Promise.all(rows.map((r) => this.in(r)));
    for (let i = 0; i < ready.length; i += 500) {
      const chunk = ready.slice(i, i + 500).map((r) => ({ id: r.id, data: r as unknown as postgres.JSONValue }));
      await this.sql`insert into ${this.sql(this.name)} ${this.sql(chunk, 'id', 'data')}`;
    }
  }

  async put(row: T) {
    const r = await this.in(row);
    await this.sql`insert into ${this.sql(this.name)} (id, data) values (${r.id}, ${this.json(r)})
      on conflict (id) do update set data = excluded.data, updated_at = now()`;
    return r.id;
  }

  async delete(id: string) {
    await this.sql`delete from ${this.sql(this.name)} where id = ${id}`;
  }

  async toArray() {
    return this.out(await this.sql<{ data: T }[]>`select data from ${this.sql(this.name)} order by id`);
  }

  async count() {
    const [r] = await this.sql<{ n: number }[]>`select count(*)::int as n from ${this.sql(this.name)}`;
    return r.n;
  }

  async clear() {
    if (this.hooks.beforeClear) {
      const rows = await this.sql<{ data: T }[]>`select data from ${this.sql(this.name)}`;
      this.owner.noteClearedFiles(await this.hooks.beforeClear(rows.map((r) => r.data)));
    }
    await this.sql`delete from ${this.sql(this.name)}`;
  }

  orderBy(field: string) {
    return {
      toArray: async () => this.out(await this.sql<{ data: T }[]>`
        select data from ${this.sql(this.name)} order by data->>${field}, id`),
    };
  }

  where(field: string): DocWhere<T> {
    return {
      equals: (value) => new PgCollection<T>(this.owner, this.name, field, { in: [value] }, this.hooks),
      anyOf: (...values) => new PgCollection<T>(this.owner, this.name, field, { in: values }, this.hooks),
      between: (from, to) => new PgCollection<T>(this.owner, this.name, field, { from, to }, this.hooks),
    };
  }
}

type Match = { in: string[] } | { from: string; to: string };

class PgCollection<T extends Row> implements DocCollection<T> {
  constructor(
    private owner: PgDocDb, private name: string, private field: string, private match: Match,
    private hooks: Hooks<T>, private filters: ((row: T) => boolean)[] = [],
  ) {}

  filter(fn: (row: T) => boolean): DocCollection<T> {
    return new PgCollection<T>(this.owner, this.name, this.field, this.match, this.hooks, [...this.filters, fn]);
  }

  private async rows(lock = false): Promise<T[]> {
    const m = this.match;
    if ('in' in m && !m.in.length) return []; // "in ()" is not valid SQL
    const sql = this.owner.q();
    const rows = await sql<{ data: T }[]>`
      select data from ${sql(this.name)}
      where ${'in' in m ? sql`data->>${this.field} in ${sql(m.in)}` : sql`data->>${this.field} >= ${m.from} and data->>${this.field} < ${m.to}`} order by id
      ${lock ? sql`for update` : sql``}`;
    return rows.map((r) => r.data).filter((r) => this.filters.every((f) => f(r)));
  }

  async toArray() {
    const plain = await this.rows();
    return this.hooks.afterRead ? this.hooks.afterRead(plain) : plain;
  }

  async count() { return (await this.rows()).length; }

  async modify(fn: (row: T) => void) {
    return this.owner.transaction(async () => {
      const rows = await this.rows(true);
      const sql = this.owner.q();
      for (const r of rows) {
        fn(r);
        await sql`update ${sql(this.name)} set data = ${sql.json(r as unknown as postgres.JSONValue)}, updated_at = now() where id = ${r.id}`;
      }
      return rows.length;
    });
  }
}
