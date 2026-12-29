// The small slice of a document database that CoreStore uses. Dexie (browser) and PgDocDb (server, Postgres)
// both provide it, so the business logic is written once.
import type { AppNotification, Dropoff, DropoffLog, Feedback, Photo, Profile, SettingsRow, StatusEvent, Tag, TrainingSpot, Zone } from './types';

export interface DocCollection<T> {
  filter(fn: (row: T) => boolean): DocCollection<T>;
  toArray(): Promise<T[]>;
  count(): Promise<number>;
  /** Changes every matching row in place; returns how many changed. */
  modify(fn: (row: T) => void): Promise<number>;
}

export interface DocWhere<T> {
  equals(value: string): DocCollection<T>;
  anyOf(...values: string[]): DocCollection<T>;
  /** From `from` up to, not including, `to`. For text that sorts in order, like ISO times. */
  between(from: string, to: string): DocCollection<T>;
}

export interface DocTable<T extends { id: string }> {
  get(id: string): Promise<T | undefined>;
  add(row: T): Promise<unknown>;
  bulkAdd(rows: T[]): Promise<unknown>;
  put(row: T): Promise<unknown>;
  delete(id: string): Promise<unknown>;
  toArray(): Promise<T[]>;
  count(): Promise<number>;
  clear(): Promise<unknown>;
  where(field: string): DocWhere<T>;
  orderBy(field: string): { toArray(): Promise<T[]> };
}

export interface DocDb {
  profiles: DocTable<Profile>;
  zones: DocTable<Zone>;
  tags: DocTable<Tag>;
  dropoffs: DocTable<Dropoff>;
  dropoffLogs: DocTable<DropoffLog>;
  events: DocTable<StatusEvent>;
  photos: DocTable<Photo>;
  notifications: DocTable<AppNotification>;
  feedback: DocTable<Feedback>;
  settings: DocTable<SettingsRow>;
  training: DocTable<TrainingSpot>;
  /** Runs `fn` atomically; other writers wait. Reads inside see the transaction's own writes. */
  transaction<R>(mode: 'rw', tables: unknown, fn: () => Promise<R>): Promise<R>;
}
