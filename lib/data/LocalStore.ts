// Browser build of the DataStore: IndexedDB through Dexie, live sync across tabs through BroadcastChannel.
// No real security here: it is for building and for demos on trusted devices.
import Dexie, { type Table } from 'dexie';
import type {
  AppNotification, Bounds, ClosedReason, Dropoff, DropoffLog, NotificationType, Period, Photo, PhotoKind, Point,
  Profile, PublicTag, SeedData, StatusEvent, Tag, TagSize, TagSurface, Zone,
} from './types';
import type {
  Channel, ChangeMessage, DataStore, HeatCell, HeatmapLayer, MyReport, NeighborhoodStats, QueueItem,
} from './DataStore';
import { DataError } from './errors';
import { RULES } from '@/lib/rules/config';
import { distanceM, h3For, insideDemoArea, zoneFor } from '@/lib/rules/geo';
import { findDuplicates } from '@/lib/rules/dedupe';
import { claimExpired, isOverdue, minutesToClean, needsRealert, visibleOnPublicMap } from '@/lib/rules/sla';
import { newId, transitionDropoff, transitionTag } from '@/lib/rules/stateMachine';
import { computeMetrics, median, type Metrics } from '@/lib/rules/metrics';

class WstedDB extends Dexie {
  profiles!: Table<Profile, string>;
  zones!: Table<Zone, string>;
  tags!: Table<Tag, string>;
  dropoffs!: Table<Dropoff, string>;
  dropoffLogs!: Table<DropoffLog, string>;
  events!: Table<StatusEvent, string>;
  photos!: Table<Photo, string>;
  notifications!: Table<AppNotification, string>;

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
  }
}

export interface LocalStoreOptions {
  dbName?: string;
  now?: () => string;
  /** Strips location metadata from a photo before it is stored. */
  sanitizePhoto?: (blob: Blob) => Promise<Blob>;
  /** Session key for the signed-in demo account; per tab in the browser. */
  sessionKey?: string;
  seed?: (now: string) => SeedData;
}

const SESSION_KEY = 'wsted.actor';
const addMinutes = (iso: string, m: number) => new Date(Date.parse(iso) + m * 60_000).toISOString();
const inPeriod = (at: string, p: Period) => at >= p.from && at < p.to;
const inBounds = (p: Point, b?: Bounds) => !b || (p.lat <= b.north && p.lat >= b.south && p.lng <= b.east && p.lng >= b.west);

export class LocalStore implements DataStore {
  private db: WstedDB;
  private now: () => string;
  private sanitize: (b: Blob) => Promise<Blob>;
  private seed?: (now: string) => SeedData;
  private actorId: string | null = null;
  private sessionKey: string;
  private listeners = new Set<(m: ChangeMessage) => void>();
  private channel: BroadcastChannel | null = null;

  constructor(opts: LocalStoreOptions = {}) {
    this.db = new WstedDB(opts.dbName ?? 'wsted-demo');
    this.now = opts.now ?? (() => new Date().toISOString());
    this.sanitize = opts.sanitizePhoto ?? (async (b) => b);
    this.seed = opts.seed;
    this.sessionKey = opts.sessionKey ?? SESSION_KEY;
    if (typeof sessionStorage !== 'undefined') this.actorId = sessionStorage.getItem(this.sessionKey);
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('wsted-demo');
      this.channel.onmessage = (e: MessageEvent<ChangeMessage>) => this.listeners.forEach((l) => l(e.data));
    }
  }

  // ---------- plumbing ----------

  private emit(msg: ChangeMessage) {
    this.listeners.forEach((l) => l(msg));
    this.channel?.postMessage(msg);
  }

  private async actor(): Promise<Profile> {
    if (!this.actorId) throw new DataError('forbidden', 'Not signed in');
    const p = await this.db.profiles.get(this.actorId);
    if (!p) throw new DataError('forbidden', 'Unknown account');
    return p;
  }

  private async need(roles: Profile['role'][]): Promise<Profile> {
    const p = await this.actor();
    if (!roles.includes(p.role)) throw new DataError('forbidden', `Needs role ${roles.join(' or ')}`);
    return p;
  }

  private async getTag(id: string): Promise<Tag> {
    const t = await this.db.tags.get(id);
    if (!t) throw new DataError('not_found', 'No such tag');
    return t;
  }

  private async getDropoff(id: string): Promise<Dropoff> {
    const d = await this.db.dropoffs.get(id);
    if (!d) throw new DataError('not_found', 'No such drop-off');
    return d;
  }

  private assertNear(a: Point, b: Point) {
    const d = distanceM(a, b);
    if (d > RULES.onSiteRadiusM) throw new DataError('too_far', `You are ${Math.round(d)} m away`, { distanceM: Math.round(d) });
  }

  private async savePhoto(kind: PhotoKind, blob: Blob | undefined, point: Point, ref: { tagId?: string; dropoffId?: string }) {
    if (!blob) return;
    const clean = await this.sanitize(blob);
    await this.db.photos.add({ id: newId('ph'), kind, blob: clean, point, takenAt: this.now(), ...ref });
  }

  private async notify(userIds: string[], type: NotificationType, ref: { tagId?: string; dropoffId?: string }) {
    const at = this.now();
    const rows = [...new Set(userIds)].map((userId) => ({ id: newId('nt'), userId, type, at, ...ref }));
    if (rows.length) {
      await this.db.notifications.bulkAdd(rows);
      this.emit({ channel: 'notifications' });
    }
  }

  private async onShiftIn(zoneId: string) {
    return (await this.db.profiles.where('zoneId').equals(zoneId).toArray())
      .filter((p) => p.role === 'contractor' && p.onShift)
      .map((p) => p.id);
  }

  private async admins() {
    return (await this.db.profiles.where('role').equals('admin').toArray()).map((p) => p.id);
  }

  private async moveTag(tag: Tag, to: Tag['status'], actorId: string, patch: Partial<Tag> = {}, meta?: Record<string, unknown>) {
    const { tag: next, event } = transitionTag(tag, to, actorId, this.now(), meta);
    const saved = { ...next, ...patch };
    await this.db.transaction('rw', this.db.tags, this.db.events, async () => {
      await this.db.tags.put(saved);
      await this.db.events.add(event);
    });
    this.emit({ channel: 'tags', id: tag.id });
    return saved;
  }

  private async moveDropoff(d: Dropoff, to: Dropoff['status'], actorId: string) {
    const { dropoff, event } = transitionDropoff(d, to, actorId, this.now());
    await this.db.transaction('rw', this.db.dropoffs, this.db.events, async () => {
      await this.db.dropoffs.put(dropoff);
      await this.db.events.add(event);
    });
    this.emit({ channel: 'dropoffs', id: d.id });
    return dropoff;
  }

  private async addLog(dropoffId: string, userId: string, kind: DropoffLog['kind'], bags: number) {
    const log: DropoffLog = { id: newId('dl'), dropoffId, userId, kind, bags, at: this.now() };
    await this.db.dropoffLogs.add(log);
    return log;
  }

  // ---------- session ----------

  async whoami() {
    return this.actorId ? (await this.db.profiles.get(this.actorId)) ?? null : null;
  }

  async signInAs(userId: string) {
    const p = await this.db.profiles.get(userId);
    if (!p) throw new DataError('not_found', 'No such account');
    this.actorId = userId;
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(this.sessionKey, userId);
    return p;
  }

  async listProfiles(role?: Profile['role']) {
    return role ? this.db.profiles.where('role').equals(role).toArray() : this.db.profiles.toArray();
  }

  // ---------- resident ----------

  async createTag(input: { photo?: Blob; point: Point; size?: TagSize; surface?: TagSurface }) {
    const me = await this.need(['resident', 'volunteer', 'contractor', 'admin']);
    const now = this.now();
    const lastHour = await this.db.tags.where('reporterId').equals(me.id).filter((t) => t.createdAt >= addMinutes(now, -60)).count();
    if (lastHour >= RULES.reportRateLimitPerHour) throw new DataError('rate_limited', 'Too many reports in the last hour');
    if (!insideDemoArea(input.point)) throw new DataError('outside_area', 'Outside the demo area');
    const zone = zoneFor(input.point, await this.db.zones.toArray());
    if (!zone) throw new DataError('outside_area', 'Outside every zone');

    const draft: Tag = {
      id: newId('tag'), point: input.point, h3: h3For(input.point), zoneId: zone.id, status: 'reported',
      size: input.size, surface: input.surface, reporterId: me.id, createdAt: now, duplicateCount: 0,
    };
    const reportedEvent: StatusEvent = { id: newId('ev'), subject: 'tag', subjectId: draft.id, actorId: me.id, from: null, to: 'reported', at: now };
    await this.db.transaction('rw', this.db.tags, this.db.events, this.db.profiles, async () => {
      await this.db.tags.add(draft);
      await this.db.events.add(reportedEvent);
      await this.db.profiles.update(me.id, { reportCount: me.reportCount + 1 });
    });
    await this.savePhoto('before', input.photo, input.point, { tagId: draft.id });

    if (me.reportCount < RULES.newReporterModeration) {
      this.emit({ channel: 'tags', id: draft.id });
      return draft; // stays Reported until an admin approves it
    }
    const open = await this.moveTag(draft, 'open', me.id);
    await this.notify(await this.onShiftIn(zone.id), 'new_tag', { tagId: open.id });
    return open;
  }

  async checkDuplicate(point: Point) {
    return findDuplicates(point, await this.db.tags.toArray(), this.now());
  }

  async confirmDuplicate(tagId: string) {
    await this.actor();
    const t = await this.getTag(tagId);
    const next = { ...t, duplicateCount: t.duplicateCount + 1 };
    await this.db.tags.put(next);
    this.emit({ channel: 'tags', id: tagId });
    return next;
  }

  async listPublicMap(bounds?: Bounds) {
    const now = this.now();
    const tags: PublicTag[] = (await this.db.tags.toArray())
      .filter((t) => visibleOnPublicMap(t, now) && inBounds(t.point, bounds))
      .map(({ id, point, status, createdAt, cleanedAt }) => ({ id, point, status, createdAt, cleanedAt }));
    const dropoffs = (await this.db.dropoffs.toArray()).filter((d) => inBounds(d.point, bounds));
    return { tags, dropoffs };
  }

  async listMyReports(): Promise<MyReport[]> {
    const me = await this.actor();
    const mine = await this.db.tags.where('reporterId').equals(me.id).toArray();
    return mine.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((tag) => ({ tag, minutesToClean: minutesToClean(tag) }));
  }

  async logDrop(dropoffId: string, point: Point, bags = 1) {
    const me = await this.actor();
    const d = await this.getDropoff(dropoffId);
    this.assertNear(point, d.point);
    if (d.status !== 'available') throw new DataError('bad_transition', 'This drop-off is not taking bags right now');
    const log = await this.addLog(d.id, me.id, 'drop', bags);
    this.emit({ channel: 'dropoffs', id: d.id });
    return log;
  }

  async reportFull(dropoffId: string) {
    const me = await this.actor();
    const d = await this.getDropoff(dropoffId);
    if (d.status === 'full') return d;
    const next = await this.moveDropoff(d, 'full', me.id);
    await this.addLog(d.id, me.id, 'full_report', 0);
    await this.notify([...(await this.onShiftIn(d.zoneId)), ...(await this.admins())], 'dropoff_full', { dropoffId: d.id });
    return next;
  }

  async neighborhoodStats(period: Period): Promise<NeighborhoodStats> {
    const roles = new Map((await this.db.profiles.toArray()).map((p) => [p.id, p.role]));
    const cleaned = (await this.db.events.where('to').equals('cleaned').toArray()).filter((e) => e.subject === 'tag' && inPeriod(e.at, period));
    const drops = (await this.db.dropoffLogs.where('kind').equals('drop').toArray()).filter((l) => inPeriod(l.at, period));
    return {
      cleaned: cleaned.length,
      cleanedByNeighbors: cleaned.filter((e) => roles.get(e.actorId) === 'volunteer').length,
      bagsDroppedOff: drops.reduce((s, l) => s + l.bags, 0),
    };
  }

  async setVolunteer(on: boolean) {
    const me = await this.need(['resident', 'volunteer']);
    const next: Profile = { ...me, role: on ? 'volunteer' : 'resident', volunteerRadiusM: on ? me.volunteerRadiusM ?? 300 : me.volunteerRadiusM };
    await this.db.profiles.put(next);
    this.emit({ channel: 'profiles', id: me.id });
    return next;
  }

  // ---------- contractor and volunteer ----------

  async setShift(on: boolean) {
    const me = await this.need(['contractor']);
    const next = { ...me, onShift: on };
    await this.db.profiles.put(next);
    this.emit({ channel: 'profiles', id: me.id });
    return next;
  }

  async listQueue(from?: Point): Promise<QueueItem[]> {
    const me = await this.need(['contractor', 'volunteer']);
    const now = this.now();
    const age = (iso: string) => (Date.parse(now) - Date.parse(iso)) / 60_000;
    const dist = (p: Point) => (from ? distanceM(from, p) : undefined);
    const tags = await this.db.tags.toArray();

    const mine = tags.filter((t) => t.assigneeId === me.id && (t.status === 'assigned' || t.status === 'on_site'));
    const open = tags.filter((t) => (t.status === 'open' || t.status === 'overdue') && (
      me.role === 'contractor' ? t.zoneId === me.zoneId : !from || distanceM(from, t.point) <= (me.volunteerRadiusM ?? 300)
    ));
    const items: QueueItem[] = [...mine, ...open].map((t) => ({ kind: 'tag', tag: t, distanceM: dist(t.point), ageMinutes: age(t.createdAt) }));
    if (me.role === 'contractor') {
      const full = (await this.db.dropoffs.toArray()).filter((d) => d.status === 'full' && d.zoneId === me.zoneId);
      const logs = await this.db.dropoffLogs.where('kind').equals('full_report').toArray();
      for (const d of full) {
        const reported = logs.filter((l) => l.dropoffId === d.id).map((l) => l.at).sort().pop() ?? now;
        items.push({ kind: 'dropoff', dropoff: d, distanceM: dist(d.point), ageMinutes: age(reported) });
      }
    }
    const rank = (i: QueueItem) => (i.tag && i.tag.assigneeId === me.id ? 0 : 1);
    return items.sort((a, b) => rank(a) - rank(b) || b.ageMinutes - a.ageMinutes || (a.distanceM ?? 0) - (b.distanceM ?? 0));
  }

  async assignTag(tagId: string, userId: string) {
    const me = await this.need(['admin', 'contractor']);
    if (me.role === 'contractor' && userId !== me.id) throw new DataError('forbidden', 'Contractors can only accept for themselves');
    const assignee = await this.db.profiles.get(userId);
    if (!assignee || assignee.role !== 'contractor') throw new DataError('forbidden', 'Only contractors can be dispatched');
    const t = await this.getTag(tagId);
    const next = await this.moveTag(t, 'assigned', me.id, { assigneeId: userId }, { dispatchedBy: me.role });
    if (me.role === 'admin') await this.notify([userId], 'tag_dispatched', { tagId });
    return next;
  }

  async claimTag(tagId: string) {
    const me = await this.need(['volunteer']);
    const t = await this.getTag(tagId);
    if (t.status === 'assigned' || t.status === 'on_site') throw new DataError('already_claimed', 'Someone is already on it');
    return this.moveTag(t, 'assigned', me.id, { assigneeId: me.id, claimedUntil: addMinutes(this.now(), RULES.claimHoldMinutes) }, { claim: true });
  }

  async arrive(tagId: string, point: Point) {
    const me = await this.need(['contractor', 'volunteer']);
    const t = await this.getTag(tagId);
    if (t.assigneeId !== me.id) throw new DataError('forbidden', 'Not your job');
    this.assertNear(point, t.point);
    return this.moveTag(t, 'on_site', me.id, {}, { distanceM: Math.round(distanceM(point, t.point)) });
  }

  async confirmClean(tagId: string, photo: Blob | undefined, point: Point) {
    const me = await this.need(['contractor', 'volunteer']);
    let t = await this.getTag(tagId);
    if (t.assigneeId !== me.id) throw new DataError('forbidden', 'Not your job');
    this.assertNear(point, t.point);
    if (t.status === 'assigned') t = await this.arrive(tagId, point);
    await this.savePhoto('after', photo, point, { tagId });
    const next = await this.moveTag(t, 'cleaned', me.id, { claimedUntil: undefined }, { distanceM: Math.round(distanceM(point, t.point)) });
    await this.notify([t.reporterId], 'tag_cleaned', { tagId });
    return next;
  }

  async closeNotCleanable(tagId: string, reason: ClosedReason, note?: string) {
    const me = await this.need(['contractor', 'volunteer', 'admin']);
    const t = await this.getTag(tagId);
    if (me.role !== 'admin' && t.assigneeId !== me.id) throw new DataError('forbidden', 'Not your job');
    const next = await this.moveTag(t, 'not_cleanable', me.id, { closedReason: reason, closedNote: note }, { reason });
    await this.notify([t.reporterId, ...(await this.admins())], 'not_cleanable', { tagId });
    return next;
  }

  async serviceDropoff(dropoffId: string, photo: Blob | undefined, bags: number, point: Point) {
    const me = await this.need(['contractor']);
    const d = await this.getDropoff(dropoffId);
    this.assertNear(point, d.point);
    await this.savePhoto('service', photo, point, { dropoffId });
    await this.addLog(d.id, me.id, 'serviced', bags);
    if (d.status === 'full') return this.moveDropoff(d, 'available', me.id);
    const next = { ...d, lastServicedAt: this.now() };
    await this.db.dropoffs.put(next);
    this.emit({ channel: 'dropoffs', id: d.id });
    return next;
  }

  async listNotifications() {
    const me = await this.actor();
    return (await this.db.notifications.where('userId').equals(me.id).toArray()).sort((a, b) => b.at.localeCompare(a.at));
  }

  // ---------- admin ----------

  async listTags(filter?: { statuses?: Tag['status'][] }) {
    const all = await this.db.tags.toArray();
    return filter?.statuses ? all.filter((t) => filter.statuses!.includes(t.status)) : all;
  }

  async listDropoffs() { return this.db.dropoffs.toArray(); }
  async listZones() { return this.db.zones.toArray(); }

  async listEvents(period?: Period) {
    const all = await this.db.events.orderBy('at').toArray();
    return period ? all.filter((e) => inPeriod(e.at, period)) : all;
  }

  async moderate(tagId: string, decision: 'approve' | 'reject') {
    const me = await this.need(['admin']);
    const t = await this.getTag(tagId);
    const next = await this.moveTag(t, decision === 'approve' ? 'open' : 'rejected', me.id);
    if (decision === 'approve') await this.notify(await this.onShiftIn(t.zoneId), 'new_tag', { tagId });
    return next;
  }

  async upsertZone(zone: Zone) {
    await this.need(['admin']);
    await this.db.zones.put(zone);
    return zone;
  }

  async upsertDropoff(dropoff: Dropoff) {
    await this.need(['admin']);
    await this.db.dropoffs.put(dropoff);
    this.emit({ channel: 'dropoffs', id: dropoff.id });
    return dropoff;
  }

  async metrics(period: Period): Promise<Metrics> {
    const [tags, events, zones, profiles] = await Promise.all([
      this.db.tags.toArray(), this.db.events.toArray(), this.db.zones.toArray(), this.db.profiles.toArray(),
    ]);
    return computeMetrics({ tags, events, zones, profiles, period, now: this.now() });
  }

  async heatmap(layer: HeatmapLayer, period: Period): Promise<HeatCell[]> {
    const tags = await this.db.tags.toArray();
    const cells = new Map<string, number[]>();
    const push = (h: string, v: number) => cells.set(h, [...(cells.get(h) ?? []), v]);
    if (layer === 'volume') {
      tags.filter((t) => t.status !== 'rejected' && inPeriod(t.createdAt, period)).forEach((t) => push(t.h3, 1));
    } else {
      tags.filter((t) => t.status === 'cleaned' && t.cleanedAt && inPeriod(t.cleanedAt, period))
        .forEach((t) => push(t.h3, minutesToClean(t) ?? 0));
    }
    return [...cells].flatMap(([h3, vs]) => {
      if (layer === 'median_minutes') return vs.length >= RULES.minCleanupsForHexMedian ? [{ h3, value: median(vs)! }] : [];
      return [{ h3, value: vs.length }];
    });
  }

  async exportCsv(period: Period) {
    await this.need(['admin']);
    const esc = (v: unknown) => (v === undefined || v === null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const tags = (await this.db.tags.toArray()).filter((t) => inPeriod(t.createdAt, period));
    const logs = (await this.db.dropoffLogs.toArray()).filter((l) => inPeriod(l.at, period));
    const lines = [
      'record,id,zone_or_dropoff,status_or_kind,lat,lng,created_or_at,cleaned_at,minutes_to_clean,bags',
      ...tags.map((t) => ['tag', t.id, t.zoneId, t.status, t.point.lat, t.point.lng, t.createdAt, t.cleanedAt, minutesToClean(t)?.toFixed(0), ''].map(esc).join(',')),
      ...logs.map((l) => ['dropoff_log', l.id, l.dropoffId, l.kind, '', '', l.at, '', '', l.bags].map(esc).join(',')),
    ];
    return lines.join('\n');
  }

  // ---------- jobs ----------

  async runOverdueScan() {
    const now = this.now();
    const zones = new Map((await this.db.zones.toArray()).map((z) => [z.id, z]));
    const tags = await this.db.tags.where('status').anyOf('open', 'overdue').toArray();
    const alerts = await this.db.notifications.where('type').equals('tag_overdue').toArray();
    let n = 0;
    for (const t of tags) {
      if (isOverdue(t, zones.get(t.zoneId), now)) {
        await this.moveTag(t, 'overdue', 'system');
        await this.notify([...(await this.onShiftIn(t.zoneId)), ...(await this.admins())], 'tag_overdue', { tagId: t.id });
        n++;
      } else if (t.status === 'overdue') {
        const last = alerts.filter((a) => a.tagId === t.id).map((a) => a.at).sort().pop();
        if (needsRealert(t, last, now)) {
          await this.notify([...(await this.onShiftIn(t.zoneId)), ...(await this.admins())], 'tag_overdue', { tagId: t.id });
          n++;
        }
      }
    }
    return n;
  }

  async runClaimExpiry() {
    const now = this.now();
    const claimed = (await this.db.tags.where('status').equals('assigned').toArray()).filter((t) => claimExpired(t, now));
    for (const t of claimed) await this.moveTag(t, 'open', 'system', {}, { claimExpired: true });
    return claimed.length;
  }

  // ---------- live updates and demo ----------

  subscribe(channel: Channel, handler: (m: ChangeMessage) => void) {
    const l = (m: ChangeMessage) => { if (channel === 'all' || m.channel === channel) handler(m); };
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  }

  async resetDemo() {
    const data: SeedData = this.seed
      ? this.seed(this.now())
      : (await import('@/lib/seed')).generateSeed({ now: this.now() });
    const db = this.db;
    await db.transaction('rw', [db.profiles, db.zones, db.tags, db.dropoffs, db.dropoffLogs, db.events, db.photos, db.notifications], async () => {
      await Promise.all([db.profiles, db.zones, db.tags, db.dropoffs, db.dropoffLogs, db.events, db.photos, db.notifications].map((t) => t.clear()));
      await db.profiles.bulkAdd(data.profiles);
      await db.zones.bulkAdd(data.zones);
      await db.tags.bulkAdd(data.tags);
      await db.dropoffs.bulkAdd(data.dropoffs);
      await db.dropoffLogs.bulkAdd(data.dropoffLogs);
      await db.events.bulkAdd(data.events);
    });
    this.emit({ channel: 'tags' });
    this.emit({ channel: 'dropoffs' });
    this.emit({ channel: 'profiles' });
  }

  async simulate(): Promise<void> {
    throw new DataError('not_implemented', 'Simulate arrives in Phase 3');
  }

  /** Test helper: close the database. */
  async close() {
    this.channel?.close();
    this.db.close();
  }

  /** Test helper: delete the database. */
  async destroy() {
    await this.close();
    await Dexie.delete(this.db.name);
  }
}
