// Browser build of the DataStore: IndexedDB through Dexie, live sync across tabs through BroadcastChannel.
// No real security here: it is for building and for demos on trusted devices. The logic lives in CoreStore.
import Dexie, { type Table } from 'dexie';
import type { AppNotification, Dropoff, DropoffLog, Feedback, Photo, Profile, SeedData, SettingsRow, StatusEvent, Tag, TrainingSpot, Zone } from './types';
import type { ChangeMessage } from './DataStore';
import type { DocDb } from './docdb';
import { CoreStore, type CoreDeps } from './CoreStore';

export class WstedDB extends Dexie {
  profiles!: Table<Profile, string>;
  zones!: Table<Zone, string>;
  tags!: Table<Tag, string>;
  dropoffs!: Table<Dropoff, string>;
  dropoffLogs!: Table<DropoffLog, string>;
  events!: Table<StatusEvent, string>;
  photos!: Table<Photo, string>;
  notifications!: Table<AppNotification, string>;
  feedback!: Table<Feedback, string>;
  settings!: Table<SettingsRow, string>;
  training!: Table<TrainingSpot, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      profiles: 'id, role, zoneId',
      zones: 'id',
      tags: 'id, status, zoneId, reporterId, assigneeId, createdAt, h3',
      dropoffs: 'id, status, zoneId',
      dropoffLogs: 'id, dropoffId, userId, kind, at',
      events: 'id, subjectId, to, at',
      photos: 'id, tagId, dropoffId',
      notifications: 'id, userId, tagId, type, at',
    });
    this.version(2).stores({ feedback: 'id, userId, at' });
    this.version(3).stores({ settings: 'id' });
    this.version(4).stores({ tags: 'id, status, zoneId, reporterId, assigneeId, createdAt, cleanedAt, h3' });
    this.version(5).stores({ tags: 'id, status, zoneId, reporterId, assigneeId, createdAt, cleanedAt, h3, buildingId' });
    this.version(6).stores({ training: 'id' });
  }
}

export interface LocalStoreOptions extends Pick<CoreDeps, 'photoChecker' | 'addressGuess' | 'samplesOnly'> {
  dbName?: string;
  now?: () => string;
  /** Strips location metadata from a photo before it is stored. Required before any photo is saved. */
  sanitizePhoto?: (blob: Blob) => Promise<Blob>;
  /** Session key for the signed-in demo account; per tab in the browser. */
  sessionKey?: string;
  seed?: (now: string) => SeedData;
}

const SESSION_KEY = 'wsted.actor';

export class LocalStore extends CoreStore {
  private dexie: WstedDB;
  private channel: BroadcastChannel | null;

  constructor(opts: LocalStoreOptions = {}) {
    const dexie = new WstedDB(opts.dbName ?? 'wsted-demo');
    const key = opts.sessionKey ?? SESSION_KEY;
    let actor: string | null = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null;
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('wsted-demo') : null;
    super({
      db: dexie as unknown as DocDb,
      now: opts.now,
      sanitizePhoto: opts.sanitizePhoto,
      seed: opts.seed,
      photoChecker: opts.photoChecker,
      addressGuess: opts.addressGuess,
      samplesOnly: opts.samplesOnly,
      session: {
        get: () => actor,
        set: (id) => {
          actor = id;
          if (typeof sessionStorage === 'undefined') return;
          if (id) sessionStorage.setItem(key, id); else sessionStorage.removeItem(key);
        },
      },
      broadcast: (m) => channel?.postMessage(m),
    });
    this.dexie = dexie;
    this.channel = channel;
    if (channel) channel.onmessage = (e: MessageEvent<ChangeMessage>) => this.deliver(e.data);
  }

  /** Test helper: close the database. */
  async close() {
    this.channel?.close();
    this.dexie.close();
  }

  /** Test helper: delete the database. */
  async destroy() {
    await this.close();
    await Dexie.delete(this.dexie.name);
  }
}
