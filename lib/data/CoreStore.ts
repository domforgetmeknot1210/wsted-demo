// The DataStore logic, written once. LocalStore runs it in the browser over IndexedDB; the server runs it over
// Postgres (lib/server/PgDocDb.ts) for the shared Supabase build. Storage, session and live updates are plugged in.
import type { DocDb } from './docdb';
import type {
  Bounds, Building, BuildingInput, ChalkNumbers, ClosedReason, CrewMember, CrewRecord, CrewSpot, Dropoff, DropoffLog, DropoffStatus, FeedbackKind, FeedbackRow, Handover, HandoverInput, HandoverRow, HandoverStatus, JobSheet, MapSettings, NotificationType, Period, Photo, PhotoKind,
  Point, Profile, PublicTag, Round, SeedData, SpotLabels, StatusEvent, Tag, TagRating, TagSize, TagSurface, TestSpots, Zone,
} from './types';
import type {
  Channel, ChangeMessage, DataStore, HeatCell, HeatmapLayer, HeatmapReport, MetricsFilters, MyReport, NeighborhoodStats, QueueItem, TeamAccess,
} from './DataStore';
import { DataError } from './errors';
import { RULES } from '@/lib/rules/config';
import { withGreenpoint } from '@/lib/geo/neighborhood';
import { distanceM, h3For, reportZone, withinOnSiteRadius } from '@/lib/rules/geo';
import { cleanRating, isTest } from '@/lib/rules/spots';
import { cleanFeedback } from '@/lib/rules/feedback';
import { cleanDetails, cleanPoint, requestedTagId } from '@/lib/rules/report';
import { cleanCrewName, crewByCode, hashCrewCode, holdNumber, newCrewCode } from '@/lib/rules/crew';
import { editBuilding, hiddenFromPublic } from '@/lib/rules/buildings';
import { cleanSpotNumber, numberTaken, sameName, sortBuildings } from '@/lib/rules/labels';
import { computeBuildingReport, monthOf, periodDays, recentMonths } from '@/lib/rules/buildingReport';
import { roundIsStale } from '@/lib/rules/rounds';
import { cleanHandover, computeJobSheet, HANDOVER_STATUSES, hasPermission, hashLinkToken, isLinkToken, linkOpen, newLinkToken, samePermission } from '@/lib/rules/handover';
import { csvCell } from '@/lib/rules/csv';
import { TERMS_VERSION } from '@/lib/rules/terms';
import { findDuplicates } from '@/lib/rules/dedupe';
import { claimExpired, isOverdue, minutesToClean, needsRealert, visibleOnPublicMap } from '@/lib/rules/sla';
import { ACTIVE_TAG_STATUSES, newId, reportTag, transitionDropoff, transitionTag, type MovedBy } from '@/lib/rules/stateMachine';
import { computeHeatmap, computeMetrics, type Metrics } from '@/lib/rules/metrics';


const addMinutes = (iso: string, m: number) => new Date(Date.parse(iso) + m * 60_000).toISOString();
const inPeriod = (at: string, p: Period) => at >= p.from && at < p.to;
const toPublic = ({ id, point, status, createdAt, cleanedAt, stillThereAt, size, cleaning, live, test }: Tag): PublicTag => ({
  id, point, status, createdAt, cleanedAt, stillThereAt, size, steerClear: cleaning === 'hard', test: isTest({ live, test }),
});
/** Who else confirmed a spot, and the team's own labels, are not for the person who reported it, or for the crew. */
const forOthers = (t: Tag): Tag => {
  const { confirmedBy: _c, spotNumber: _n, buildingId: _b, ...rest } = t; void _c; void _n; void _b;
  return rest;
};
const CLOSED_REASONS: ClosedReason[] = ['not_found', 'inaccessible', 'hazardous'];
const capBags = (n: number, max: number) => Math.min(max, Math.max(1, Math.round(Number.isFinite(n) ? n : 1)));
const inBounds = (p: Point, b?: Bounds) => !b || (p.lat <= b.north && p.lat >= b.south && p.lng <= b.east && p.lng >= b.west);

export interface SessionPort { get(): string | null; set(id: string | null): void }

export interface CoreDeps {
  db: DocDb;
  now?: () => string;
  /** Strips location metadata from a photo before it is stored. Required before any photo is saved. */
  sanitizePhoto?: (blob: Blob) => Promise<Blob>;
  seed?: (now: string) => SeedData;
  /** Who is signed in: per tab in the browser, per request on the server. */
  session: SessionPort;
  /** Tells other tabs or devices about a change. */
  broadcast?: (m: ChangeMessage) => void;
  /** Shared build: Reset demo keeps real (live) reports and their history, and replaces only generated data. */
  keepLiveOnReset?: boolean;
  /**
   * Shared build: saves a photo's bytes to file storage and returns the record without them. Runs before any
   * write transaction, so uploads never hold the write lock.
   */
  storePhoto?: (photo: Photo) => Promise<Photo>;
  /** Shared build: deletes the stored bytes of these photos. */
  removePhotoFiles?: (photos: Photo[]) => Promise<void>;
  /** Shared build without the team passcode: whoever is signed in counts as a resident, whatever their record says. */
  residentOnly?: boolean;
  /** A preview of the app: every report made here is a test. */
  testBuild?: boolean;
  /** Shared build: a report without a photo is refused, as the Log waste screen already does. */
  photoRequired?: boolean;
}

export class CoreStore implements DataStore {
  protected db: DocDb;
  protected now: () => string;
  private sanitize: (b: Blob) => Promise<Blob>;
  private seed?: (now: string) => SeedData;
  private session: SessionPort;
  private broadcast: (m: ChangeMessage) => void;
  private keepLiveOnReset: boolean;
  private storePhoto?: (photo: Photo) => Promise<Photo>;
  private removePhotoFiles: (photos: Photo[]) => Promise<void>;
  private residentOnly: boolean;
  private testBuild: boolean;
  private photoRequired: boolean;
  private listeners = new Set<(m: ChangeMessage) => void>();

  constructor(deps: CoreDeps) {
    this.db = deps.db;
    this.now = deps.now ?? (() => new Date().toISOString());
    this.sanitize = deps.sanitizePhoto ?? (async () => {
      throw new DataError('not_implemented', 'No photo sanitizer configured; refusing to store an unsanitized photo');
    });
    this.seed = deps.seed;
    this.session = deps.session;
    this.broadcast = deps.broadcast ?? (() => {});
    this.keepLiveOnReset = deps.keepLiveOnReset ?? false;
    this.storePhoto = deps.storePhoto;
    this.removePhotoFiles = deps.removePhotoFiles ?? (async () => {});
    this.residentOnly = deps.residentOnly ?? false;
    this.testBuild = deps.testBuild ?? false;
    this.photoRequired = deps.photoRequired ?? false;
  }

  private get actorId(): string | null { return this.session.get(); }

  /** Delivers a change that happened elsewhere (another tab, another device) to this store's listeners. */
  deliver(msg: ChangeMessage) { this.listeners.forEach((l) => l(msg)); }

  // ---------- plumbing ----------

  private emit(msg: ChangeMessage) {
    this.listeners.forEach((l) => l(msg));
    this.broadcast(msg);
  }

  /** This tab only: the signed-in account is per tab, so other tabs must not hear it. */
  private emitLocal(msg: ChangeMessage) {
    this.listeners.forEach((l) => l(msg));
  }

  private async actor(): Promise<Profile> {
    if (!this.actorId) throw new DataError('forbidden', 'Not signed in');
    const p = await this.db.profiles.get(this.actorId);
    if (!p) throw new DataError('forbidden', 'Unknown account');
    return this.limited(p);
  }

  private limited(p: Profile): Profile { return this.residentOnly ? { ...p, role: 'resident' } : p; }

  private async need(roles: Profile['role'][]): Promise<Profile> {
    const p = await this.actor();
    if (!roles.includes(p.role)) throw new DataError('forbidden', `Needs role ${roles.join(' or ')}`);
    return p;
  }

  private async getTagRecord(id: string): Promise<Tag> {
    const t = await this.db.tags.get(id);
    if (!t) throw new DataError('not_found', 'No such tag');
    return t;
  }

  private async getDropoff(id: string): Promise<Dropoff> {
    const d = await this.db.dropoffs.get(id);
    if (!d) throw new DataError('not_found', 'No such drop-off');
    return d;
  }

  private assertNear(here: Point, target: Point) {
    const d = distanceM(here, target);
    if (!withinOnSiteRadius(here, target)) throw new DataError('too_far', `You are ${Math.round(d)} m away`, { distanceM: Math.round(d) });
  }

  private async cleanPhoto(kind: PhotoKind, blob: Blob | undefined, point: Point, ref: { tagId?: string; dropoffId?: string; byCrew?: true }): Promise<Photo | null> {
    if (!blob) return null;
    const clean = await this.sanitize(blob); // throws before anything is written
    const photo: Photo = { id: newId('ph'), kind, blob: clean, point, takenAt: this.now(), ...ref };
    return this.storePhoto ? this.storePhoto(photo) : photo;
  }

  /** Runs the save that a stored photo belongs to. If it fails, the photo goes too: no file may outlive its record. */
  private async keepingPhoto<R>(photo: Photo | null, save: () => Promise<R>): Promise<R> {
    try { return await save(); } catch (e) {
      // The clean-up job catches a file that can't be deleted now; the caller should hear why the save failed.
      if (photo) await this.removePhotoFiles([photo]).catch(() => {});
      throw e;
    }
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

  /**
   * The only way a tag's status changes. Re-reads the tag inside the transaction, runs `check` on that fresh copy,
   * then applies the state machine, so two tabs acting at once cannot both win.
   */
  private async moveTag(
    tagId: string, to: Tag['status'], actorId: string,
    opts: { patch?: (t: Tag) => Partial<Tag>; meta?: Record<string, unknown>; check?: (t: Tag) => void; by?: MovedBy } = {},
  ): Promise<Tag> {
    let saved!: Tag;
    await this.db.transaction('rw', [this.db.tags, this.db.events], async () => {
      const fresh = await this.db.tags.get(tagId);
      if (!fresh) throw new DataError('not_found', 'No such tag');
      opts.check?.(fresh);
      const { tag: next, event } = transitionTag(fresh, to, actorId, this.now(), opts.meta, opts.by);
      saved = { ...next, ...(opts.patch?.(fresh) ?? {}) };
      await this.db.tags.put(saved);
      await this.db.events.add(event);
    });
    this.emit({ channel: 'tags', id: tagId });
    return saved;
  }

  private async moveDropoff(dropoffId: string, to: DropoffStatus, actorId: string, check?: (d: Dropoff) => void) {
    let saved!: Dropoff;
    await this.db.transaction('rw', [this.db.dropoffs, this.db.events], async () => {
      const fresh = await this.db.dropoffs.get(dropoffId);
      if (!fresh) throw new DataError('not_found', 'No such drop-off');
      check?.(fresh);
      const { dropoff, event } = transitionDropoff(fresh, to, actorId, this.now());
      saved = dropoff;
      await this.db.dropoffs.put(dropoff);
      await this.db.events.add(event);
    });
    this.emit({ channel: 'dropoffs', id: dropoffId });
    return saved;
  }

  private async addLog(dropoffId: string, userId: string, kind: DropoffLog['kind'], bags: number) {
    const log: DropoffLog = { id: newId('dl'), dropoffId, userId, kind, bags, at: this.now() };
    await this.db.dropoffLogs.add(log);
    return log;
  }

  // ---------- session ----------

  async whoami() {
    const p = this.actorId ? await this.db.profiles.get(this.actorId) : undefined;
    return p ? this.limited(p) : null;
  }

  async signInAs(userId: string) {
    const p = await this.db.profiles.get(userId);
    if (!p) throw new DataError('not_found', 'No such account');
    this.session.set(userId);
    this.emitLocal({ channel: 'session', id: userId });
    return p;
  }

  async signOut() {
    this.session.set(null);
    this.emitLocal({ channel: 'session' });
  }

  // The passcode guards the shared build, on its server (app/api/store). In the browser build all data is this browser's own.
  async teamAccess(): Promise<TeamAccess> { return 'open'; }
  async unlockTeam(passcode: string): Promise<void> { void passcode; }
  async lockTeam(): Promise<void> {}

  async listProfiles(role?: Profile['role'], ids?: string[]) {
    if (ids) return (await this.db.profiles.where('id').anyOf(...ids).toArray()).filter((p) => !role || p.role === role);
    return role ? this.db.profiles.where('role').equals(role).toArray() : this.db.profiles.toArray();
  }

  // ---------- resident ----------

  async createTag(input: { photo?: Blob; point: Point; size?: TagSize; surface?: TagSurface; test?: boolean; requestId?: string }) {
    const me = await this.need(['resident', 'volunteer', 'contractor', 'admin']);
    const now = this.now();
    const id = requestedTagId(input?.requestId) ?? newId('tag');
    const before = await this.db.tags.get(id);
    if (before) return this.sentBefore(before, me); // ahead of the limit: a retry is not another report
    await this.checkReportLimit(me.id, now);
    const point = cleanPoint(input?.point);
    const zone = point && reportZone(point, await this.listZones());
    if (!zone) throw new DataError('outside_area', 'Outside Williamsburg and Greenpoint');
    if (this.photoRequired && !(input.photo instanceof Blob)) throw new DataError('bad_photo', 'A report needs a photo');

    const photo = await this.cleanPhoto('before', input.photo, point, { tagId: id });
    const { tag: draft, event } = reportTag({
      id, point, h3: h3For(point), zoneId: zone.id, status: 'reported',
      ...cleanDetails(input), reporterId: me.id, createdAt: now, duplicateCount: 0, live: true,
      ...(this.testBuild || input.test === true ? { test: true } : {}),
    }, me.id, now);
    let twin: Tag | undefined; // the same report, saved by a call that was still on its way
    const save = () => this.db.transaction('rw', [this.db.tags, this.db.events, this.db.profiles, this.db.photos], async () => {
      twin = await this.db.tags.get(id);
      if (twin) throw new DataError('conflict', 'Already reported');
      await this.checkReportLimit(me.id, now); // again, now that other writers wait: reports sent at once all count
      await this.db.tags.add(draft);
      await this.db.events.add(event);
      if (photo) await this.db.photos.add(photo);
      await this.db.profiles.where('id').equals(me.id).modify((p) => { p.reportCount += 1; });
    });
    try { await this.keepingPhoto(photo, save); } catch (e) {
      if (twin) return this.sentBefore(twin, me);
      throw e;
    }

    if (me.reportCount < RULES.newReporterModeration) {
      this.emit({ channel: 'tags', id: draft.id });
      return draft; // stays Reported until an admin approves it (off while newReporterModeration is 0)
    }
    return this.openReport(draft, me);
  }

  /** The same report can arrive twice at once. Whichever opens it first wins, and the other gets that same report back. */
  private async openReport(draft: Tag, me: Profile): Promise<Tag> {
    let open: Tag;
    try { open = await this.moveTag(draft.id, 'open', me.id); } catch (e) {
      if (e instanceof DataError && e.code === 'bad_transition') return forOthers(await this.getTagRecord(draft.id));
      throw e;
    }
    await this.notify(await this.onShiftIn(open.zoneId), 'new_tag', { tagId: open.id });
    return forOthers(open);
  }

  /** The phone sent this report again because it never heard back. Finishes what the first call may have left undone. */
  private async sentBefore(t: Tag, me: Profile): Promise<Tag> {
    if (t.reporterId !== me.id) throw new DataError('conflict', 'That report id is taken');
    if (t.status !== 'reported' || me.reportCount <= RULES.newReporterModeration) return forOthers(t);
    return this.openReport(t, me);
  }

  private async checkReportLimit(reporterId: string, now: string) {
    const lastHour = await this.db.tags.where('reporterId').equals(reporterId).filter((t) => t.createdAt >= addMinutes(now, -60)).count();
    if (lastHour >= RULES.reportRateLimitPerHour) throw new DataError('rate_limited', 'Too many reports in the last hour');
  }

  async checkDuplicate(point: Point) {
    // A test never stands in for a real report, so "Same one" can't be pressed on one. A preview compares its own tests.
    const active = (await this.db.tags.where('status').anyOf(...ACTIVE_TAG_STATUSES).toArray()).filter((t) => (!isTest(t) || (this.testBuild && this.ownTest(t))));
    return findDuplicates(point, await this.withoutClients(active), this.now()).map(toPublic);
  }

  async confirmDuplicate(tagId: string) {
    const me = await this.actor();
    let saved!: Tag;
    let counted = false;
    await this.db.transaction('rw', this.db.tags, async () => {
      saved = await this.getTagRecord(tagId);
      if (!ACTIVE_TAG_STATUSES.includes(saved.status)) throw new DataError('bad_transition', `Tag is already ${saved.status}`);
      // One phone counts once, and never for its own report. Pressing it again is not an error.
      if (saved.reporterId === me.id || saved.confirmedBy?.includes(me.id)) return;
      saved = { ...saved, duplicateCount: saved.duplicateCount + 1, confirmedBy: [...(saved.confirmedBy ?? []), me.id] };
      await this.db.tags.put(saved);
      counted = true;
    });
    if (counted) this.emit({ channel: 'tags', id: tagId });
    return { ...toPublic(saved), duplicateCount: saved.duplicateCount };
  }

  /** Off until an admin turns it on, and off when the setting can't be read: tests must never pass for real waste. */
  private async testsShown(): Promise<boolean> {
    return ((await this.db.settings.get('map').catch(() => undefined)) as MapSettings | undefined)?.showTests === true;
  }

  /** A test this account sent itself. Samples belong to nobody. */
  private ownTest(t: Tag) { return !!t.live && t.reporterId === this.actorId; }

  /** Leaves out spots at a building that is kept off the public map. A phone still sees its own reports. */
  private async withoutClients(tags: Tag[]): Promise<Tag[]> {
    if (!tags.some((t) => t.buildingId !== undefined)) return tags;
    const buildings = await this.buildings();
    return tags.filter((t) => t.reporterId === this.actorId || !hiddenFromPublic(t, buildings));
  }

  /** The spots a map can show: active ones, and those cleaned within the fade. Older ones stay in the database. */
  private async tagsOnMap(now: string): Promise<Tag[]> {
    const [active, cleaned] = await Promise.all([
      this.db.tags.where('status').anyOf(...ACTIVE_TAG_STATUSES).toArray(),
      this.db.tags.where('cleanedAt').between(addMinutes(now, -RULES.cleanedFadeMinutes), '9999').toArray(),
    ]);
    return [...active, ...cleaned.filter((t) => t.status === 'cleaned')].filter((t) => visibleOnPublicMap(t, now));
  }

  async listPublicMap(bounds?: Bounds) {
    const now = this.now();
    const showTests = await this.testsShown();
    const tags: PublicTag[] = (await this.withoutClients(await this.tagsOnMap(now)))
      .filter((t) => inBounds(t.point, bounds) && (!isTest(t) || showTests || this.ownTest(t)))
      .map(toPublic);
    const dropoffs = (await this.db.dropoffs.toArray()).filter((d) => inBounds(d.point, bounds));
    return { tags, dropoffs };
  }

  async listMyReports(): Promise<MyReport[]> {
    const me = await this.actor();
    const mine = await this.db.tags.where('reporterId').equals(me.id).toArray();
    return mine.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((tag) => ({ tag: forOthers(tag), minutesToClean: minutesToClean(tag) }));
  }

  async logDrop(dropoffId: string, point: Point, bags = 1) {
    const me = await this.actor();
    const d = await this.getDropoff(dropoffId);
    this.assertNear(point, d.point);
    if (d.status !== 'available') throw new DataError('bad_transition', 'This drop-off is not taking bags right now');
    const log = await this.addLog(d.id, me.id, 'drop', capBags(bags, RULES.maxBagsPerDrop));
    this.emit({ channel: 'dropoffs', id: d.id });
    return log;
  }

  async reportFull(dropoffId: string) {
    const me = await this.actor();
    const d = await this.getDropoff(dropoffId);
    if (d.status === 'full') return d;
    const next = await this.moveDropoff(d.id, 'full', me.id);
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

  async setVolunteer(on: boolean, acceptedCodeOfConduct = false) {
    const me = await this.need(['resident', 'volunteer']);
    if (on && !acceptedCodeOfConduct && !me.volunteerAcceptedAt) throw new DataError('forbidden', 'Accept the volunteer code of conduct first');
    const next: Profile = {
      ...me, role: on ? 'volunteer' : 'resident',
      volunteerRadiusM: me.volunteerRadiusM ?? RULES.defaultVolunteerRadiusM,
      volunteerAcceptedAt: me.volunteerAcceptedAt ?? (on ? this.now() : undefined),
    };
    await this.db.profiles.put(next);
    this.emit({ channel: 'profiles', id: me.id });
    return next;
  }

  async acceptTerms(version: string) {
    const me = await this.actor();
    if (version !== TERMS_VERSION) throw new DataError('conflict', 'Those terms have changed');
    await this.db.profiles.where('id').equals(me.id).modify((p) => { p.termsVersion = version; p.termsAcceptedAt = this.now(); });
  }

  async sendFeedback(input: { kind: FeedbackKind; text: string }) {
    const me = await this.actor();
    const clean = cleanFeedback(input);
    if (!clean) throw new DataError('bad_feedback', 'Pick what it is about and write a comment');
    const now = this.now();
    await this.db.transaction('rw', this.db.feedback, async () => {
      const lastHour = await this.db.feedback.where('userId').equals(me.id).filter((f) => f.at >= addMinutes(now, -60)).count();
      if (lastHour >= RULES.feedbackPerHour) throw new DataError('rate_limited', 'Too many comments in the last hour');
      await this.db.feedback.add({ id: newId('fb'), ...clean, at: now, userId: me.id });
    });
    this.emit({ channel: 'feedback' });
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
      me.role === 'contractor' ? t.zoneId === me.zoneId : !!from && distanceM(from, t.point) <= (me.volunteerRadiusM ?? RULES.defaultVolunteerRadiusM)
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
    // My jobs: most recently accepted first, so the one just taken is on top. Everything else: oldest first.
    const assigned = (i: QueueItem) => (rank(i) === 0 ? Date.parse(i.tag!.assignedAt ?? i.tag!.createdAt) : 0);
    return items.sort((a, b) => rank(a) - rank(b) || assigned(b) - assigned(a) || b.ageMinutes - a.ageMinutes || (a.distanceM ?? 0) - (b.distanceM ?? 0));
  }

  async assignTag(tagId: string, userId: string) {
    const me = await this.need(['admin', 'contractor']);
    if (me.role === 'contractor' && userId !== me.id) throw new DataError('forbidden', 'Contractors can only accept for themselves');
    const assignee = await this.db.profiles.get(userId);
    if (!assignee || assignee.role !== 'contractor') throw new DataError('forbidden', 'Only contractors can be dispatched');
    const next = await this.moveTag(tagId, 'assigned', me.id, { patch: () => ({ assigneeId: userId }), meta: { dispatchedBy: me.role } });
    if (me.role === 'admin') await this.notify([userId], 'tag_dispatched', { tagId });
    return next;
  }

  async claimTag(tagId: string) {
    const me = await this.need(['volunteer']);
    return this.moveTag(tagId, 'assigned', me.id, {
      check: (t) => { if (t.status === 'assigned' || t.status === 'on_site') throw new DataError('already_claimed', 'Someone is already on it'); },
      patch: () => ({ assigneeId: me.id, claimedUntil: addMinutes(this.now(), RULES.claimHoldMinutes) }),
      meta: { claim: true },
    });
  }

  async releaseTag(tagId: string) {
    const me = await this.need(['contractor', 'volunteer', 'admin']);
    return this.moveTag(tagId, 'open', me.id, {
      check: (t) => { if (me.role !== 'admin' && t.assigneeId !== me.id) throw new DataError('forbidden', 'Not your job'); },
      meta: { released: true },
    });
  }

  /** Assignee, claim still held, and within the on-site radius unless the crew disputed their phone's location. */
  private onSiteCheck(me: Profile, point: Point, locationWrong = false) {
    return (t: Tag) => {
      if (t.assigneeId !== me.id) throw new DataError('forbidden', 'Not your job');
      if (claimExpired(t, this.now())) throw new DataError('forbidden', 'Your claim has expired');
      if (!locationWrong && !t.locationDisputed) this.assertNear(point, t.point);
    };
  }

  async arrive(tagId: string, point: Point, opts: { locationWrong?: boolean } = {}) {
    const me = await this.need(['contractor', 'volunteer']);
    const t = await this.getTagRecord(tagId);
    // Only a real "too far" is worth flagging; within range the claim changes nothing.
    const disputed = opts?.locationWrong === true && !withinOnSiteRadius(point, t.point);
    return this.moveTag(tagId, 'on_site', me.id, {
      check: this.onSiteCheck(me, point, disputed),
      patch: () => (disputed ? { locationDisputed: true } : {}),
      meta: { distanceM: Math.round(distanceM(point, t.point)), ...(disputed ? { locationDisputed: true } : {}) },
    });
  }

  async confirmClean(tagId: string, photo: Blob | undefined, point: Point) {
    const me = await this.need(['contractor', 'volunteer']);
    const t = await this.getTagRecord(tagId);
    this.onSiteCheck(me, point)(t);
    // The photo is the only proof left once the distance check is skipped.
    if (t.locationDisputed && !photo) throw new DataError('bad_photo', 'An after photo is needed when the location was skipped');
    const after = await this.cleanPhoto('after', photo, point, { tagId });
    const next = await this.keepingPhoto(after, async () => {
      if (t.status === 'assigned') await this.arrive(tagId, point);
      const cleaned = await this.moveTag(tagId, 'cleaned', me.id, {
        check: (fresh) => { if (fresh.assigneeId !== me.id) throw new DataError('forbidden', 'Not your job'); },
        patch: () => ({ claimedUntil: undefined }),
        meta: { distanceM: Math.round(distanceM(point, t.point)), ...(t.locationDisputed ? { locationDisputed: true } : {}) },
      });
      if (after) await this.db.photos.add(after);
      return cleaned;
    });
    await this.notify([t.reporterId], 'tag_cleaned', { tagId });
    return next;
  }

  async closeNotCleanable(tagId: string, reason: ClosedReason, note?: string) {
    const me = await this.need(['contractor', 'volunteer', 'admin']);
    const next = await this.moveTag(tagId, 'not_cleanable', me.id, {
      check: (t) => { if (me.role !== 'admin' && t.assigneeId !== me.id) throw new DataError('forbidden', 'Not your job'); },
      patch: () => ({ closedReason: reason, closedNote: note }),
      meta: { reason },
    });
    await this.notify([next.reporterId, ...(await this.admins())], 'not_cleanable', { tagId });
    return next;
  }

  async serviceDropoff(dropoffId: string, photo: Blob | undefined, bags: number, point: Point) {
    bags = capBags(bags, RULES.maxBagsPerService);
    const me = await this.need(['contractor']);
    const d = await this.getDropoff(dropoffId);
    this.assertNear(point, d.point);
    const shot = await this.cleanPhoto('service', photo, point, { dropoffId });
    if (shot) await this.keepingPhoto(shot, () => this.db.photos.add(shot));
    await this.addLog(d.id, me.id, 'serviced', bags);
    if (d.status === 'full') return this.moveDropoff(d.id, 'available', me.id);
    let saved!: Dropoff;
    await this.db.transaction('rw', this.db.dropoffs, async () => {
      await this.db.dropoffs.where('id').equals(d.id).modify((x) => { x.lastServicedAt = this.now(); });
      saved = (await this.db.dropoffs.get(d.id))!;
    });
    this.emit({ channel: 'dropoffs', id: d.id });
    return saved;
  }

  async listNotifications() {
    const me = await this.actor();
    return (await this.db.notifications.where('userId').equals(me.id).toArray()).sort((a, b) => b.at.localeCompare(a.at));
  }

  async markNotificationsRead(ids?: string[]) {
    const me = await this.actor();
    const at = this.now();
    const n = await this.db.notifications.where('userId').equals(me.id)
      .filter((x) => !x.readAt && (!ids || ids.includes(x.id)))
      .modify((x) => { x.readAt = at; });
    if (n) this.emit({ channel: 'notifications' });
    return n;
  }

  // ---------- crew (1.3) ----------

  private async crewRecords(): Promise<CrewRecord[]> {
    const row = await this.db.settings.get('crew');
    return row?.id === 'crew' ? row.list : [];
  }

  /** Someone on the list right now: removing a person closes everything to them at once. */
  private async needCrew(): Promise<Profile> {
    const me = await this.need(['contractor']);
    if (!me.crew || !(await this.crewRecords()).some((c) => c.id === me.id)) throw new DataError('forbidden', 'Needs a crew sign-in');
    return me;
  }

  /** In the shared build the server checks the code itself and keeps a cookie (lib/server/crewPass.ts). */
  async enterCrewCode(code: string) {
    const member = await crewByCode(await this.crewRecords(), code);
    if (!member) throw new DataError('passcode_wrong', 'That code is not right.');
    return this.signInAs(member.id);
  }

  async getCrewMember() {
    return this.needCrew().catch((e) => { if (e instanceof DataError) return null; throw e; });
  }

  async leaveCrew() { await this.signOut(); }

  /** Numbers on spots still on the street. */
  private async numbersInUse(): Promise<number[]> {
    const tags = await this.db.tags.where('status').anyOf('reported', ...ACTIVE_TAG_STATUSES).toArray();
    return tags.flatMap((t) => t.spotNumber ?? []);
  }

  private async numbersRow(): Promise<ChalkNumbers | undefined> {
    const row = await this.db.settings.get('numbers');
    return row?.id === 'numbers' ? row : undefined;
  }

  async getCrewNumber() {
    const me = await this.needCrew();
    return this.db.transaction('rw', [this.db.settings, this.db.tags], async () => {
      const { number, row } = holdNumber(await this.numbersRow(), me.id, await this.numbersInUse());
      await this.db.settings.put(row);
      return number;
    });
  }

  /** Call inside a transaction with the tag: refuses a number that is in use, and lets go of it if this person held it. */
  private async useNumber(me: Profile, spot: Tag) {
    const active = await this.db.tags.where('status').anyOf('reported', ...ACTIVE_TAG_STATUSES).toArray();
    if (numberTaken({ ...spot, status: 'open' }, active)) throw new DataError('number_taken', `Number ${spot.spotNumber} is on another spot`);
    const row = await this.numbersRow();
    if (row && row.held[me.id] === spot.spotNumber) {
      const held = { ...row.held };
      delete held[me.id];
      await this.db.settings.put({ ...row, held });
    }
  }

  private crewView(t: Tag, names: Map<string, string>): CrewSpot {
    const { id, point, zoneId, spotNumber, size, cleaning, createdAt, stillThereAt } = t;
    return { id, point, zoneId, spotNumber, size, cleaning, createdAt, stillThereAt, test: isTest(t), loggedBy: names.get(t.reporterId) };
  }

  async logSpot(input: { photo: Blob; point: Point; spotNumber: number; requestId?: string; test?: boolean; roundId?: string }) {
    const me = await this.needCrew();
    const view = (t: Tag) => this.crewView(t, new Map([[me.id, me.displayName]]));
    const now = this.now();
    const id = requestedTagId(input?.requestId) ?? newId('tag');
    const mine = (t: Tag) => { if (t.reporterId !== me.id) throw new DataError('conflict', 'That report id is taken'); return view(t); };
    const before = await this.db.tags.get(id);
    if (before) return mine(before);
    const number = cleanSpotNumber(input?.spotNumber);
    if (number === null) throw new DataError('bad_label', 'A spot needs its chalk number');
    if (!(input.photo instanceof Blob)) throw new DataError('bad_photo', 'A spot needs a photo');
    const point = cleanPoint(input.point);
    const zone = point && reportZone(point, await this.listZones());
    if (!zone) throw new DataError('outside_area', 'Outside Williamsburg and Greenpoint');
    const photo = await this.cleanPhoto('before', input.photo, point, { tagId: id, byCrew: true });
    const { tag: draft, event } = reportTag({
      id, point, h3: h3For(point), zoneId: zone.id, status: 'reported', reporterId: me.id, createdAt: now, checkedAt: now,
      duplicateCount: 0, live: true, spotNumber: number, ...(this.testBuild || input.test === true ? { test: true } : {}),
    }, me.id, now);
    const opened = transitionTag(draft, 'open', me.id, now);
    let twin: Tag | undefined;
    try {
      await this.keepingPhoto(photo, () => this.db.transaction('rw', [this.db.tags, this.db.events, this.db.profiles, this.db.photos, this.db.settings], async () => {
        twin = await this.db.tags.get(id);
        if (twin) throw new DataError('conflict', 'Already logged');
        const lastHour = await this.db.tags.where('reporterId').equals(me.id).filter((t) => t.createdAt >= addMinutes(now, -60)).count();
        if (lastHour >= RULES.crewReportsPerHour) throw new DataError('rate_limited', 'Too many spots in the last hour');
        await this.useNumber(me, draft);
        await this.db.tags.add({ ...opened.tag, ...(await this.roundBuilding(me, input.roundId)) });
        await this.db.events.bulkAdd([{ ...event, meta: { crew: true } }, opened.event]);
        if (photo) await this.db.photos.add(photo);
        await this.db.profiles.where('id').equals(me.id).modify((p) => { p.reportCount += 1; });
      }));
    } catch (e) {
      if (twin) return mine(twin);
      throw e;
    }
    this.emit({ channel: 'tags', id });
    return view(opened.tag);
  }

  async listCrewSpots() {
    await this.needCrew();
    const spots = (await this.db.tags.where('status').anyOf(...ACTIVE_TAG_STATUSES).toArray()).filter((t) => t.live);
    const people = await this.db.profiles.where('id').anyOf(...new Set(spots.map((t) => t.reporterId))).toArray();
    const names = new Map(people.filter((p) => p.crew).map((p) => [p.id, p.displayName]));
    return spots.map((t) => this.crewView(t, names));
  }

  async cleanSpot(tagId: string, input: { photo: Blob; point: Point; spotNumber?: number; locationWrong?: boolean; roundId?: string }) {
    const me = await this.needCrew();
    const spot = await this.getTagRecord(tagId);
    if (spot.status === 'cleaned') {
      // Sent again because the phone never heard back: the same person's own clean is already saved.
      const done = (await this.db.events.where('subjectId').equals(tagId).toArray()).find((e) => e.to === 'cleaned');
      if (done?.actorId === me.id) return;
    }
    if (!(input?.photo instanceof Blob)) throw new DataError('bad_photo', 'A cleaned spot needs an after photo');
    const point = cleanPoint(input.point);
    if (!point) throw new DataError('too_far', 'No location');
    const far = !withinOnSiteRadius(point, spot.point);
    if (far && input.locationWrong !== true) this.assertNear(point, spot.point);
    const spotNumber = spot.spotNumber ?? cleanSpotNumber(input.spotNumber);
    if (spotNumber === null) throw new DataError('bad_label', 'A spot needs its chalk number');
    const photo = await this.cleanPhoto('after', input.photo, point, { tagId, byCrew: true });
    await this.keepingPhoto(photo, () => this.db.transaction('rw', [this.db.tags, this.db.events, this.db.photos, this.db.settings], async () => {
      const fresh = await this.getTagRecord(tagId);
      if (fresh.spotNumber === undefined) await this.useNumber(me, { ...fresh, spotNumber });
      const building = await this.roundBuilding(me, input.roundId);
      await this.moveTag(tagId, 'cleaned', me.id, {
        by: 'crew',
        patch: (t) => ({ ...(t.buildingId === undefined ? building : {}), spotNumber: t.spotNumber ?? spotNumber, checkedAt: t.checkedAt ?? this.now() }),
        meta: { crew: true, afterPhoto: true, distanceM: Math.round(distanceM(point, spot.point)), ...(far ? { locationDisputed: true } : {}) },
      });
      if (photo) await this.db.photos.add(photo);
    }));
    await this.notify([spot.reporterId], 'tag_cleaned', { tagId });
  }

  async closeSpot(tagId: string, reason: ClosedReason) {
    const me = await this.needCrew();
    if (!CLOSED_REASONS.includes(reason)) throw new DataError('bad_label', 'Say why it was not cleaned');
    const next = await this.moveTag(tagId, 'not_cleanable', me.id, { by: 'crew', patch: () => ({ closedReason: reason }), meta: { crew: true, reason } });
    await this.notify([next.reporterId, ...(await this.admins())], 'not_cleanable', { tagId });
  }

  async listCrew(): Promise<CrewMember[]> {
    await this.need(['admin']);
    return (await this.crewRecords()).map(({ id, name, addedAt }) => ({ id, name, addedAt })).sort((a, b) => a.name.localeCompare(b.name));
  }

  private async rounds(when: string): Promise<Round[]> {
    const row = await this.db.settings.get(`rounds:${when}`);
    return row && 'rounds' in row ? row.rounds : [];
  }

  /** Closes a round and files it under the month it started. Call inside a transaction with settings. */
  private async fileRound(r: Round): Promise<Round> {
    const done = { ...r, finishedAt: this.now() };
    const month = monthOf(r.startedAt);
    await this.db.settings.put({ id: 'rounds:open', rounds: (await this.rounds('open')).filter((o) => o.id !== r.id) });
    await this.db.settings.put({ id: `rounds:${month}`, rounds: [...(await this.rounds(month)), done] });
    return done;
  }

  /**
   * The building of the round a spot was taken in. The phone names the round, so a photo sent late, after Finish or
   * during the next round, still joins the right building. Only this person's own, recent round counts.
   */
  private async roundBuilding(me: Profile, roundId: unknown): Promise<{ buildingId?: string }> {
    if (typeof roundId !== 'string') return {};
    const now = this.now();
    const months = [...new Set([monthOf(now), monthOf(addMinutes(now, -RULES.roundMaxMinutes))])];
    const rounds = (await Promise.all(['open', ...months].map((m) => this.rounds(m)))).flat();
    const r = rounds.find((x) => x.id === roundId && x.crewId === me.id);
    return r && !roundIsStale(r, now) ? { buildingId: r.buildingId } : {};
  }

  async getCrewRounds() {
    const me = await this.needCrew();
    const open = (await this.rounds('open')).find((r) => r.crewId === me.id) ?? null;
    return { buildings: sortBuildings(await this.buildings()).map(({ id, name }) => ({ id, name })), open };
  }

  async startRound(buildingId: string) {
    const me = await this.needCrew();
    let round!: Round;
    await this.db.transaction('rw', this.db.settings, async () => {
      if (!(await this.buildings()).some((b) => b.id === buildingId)) throw new DataError('not_found', 'No such building');
      const now = this.now();
      const mine = (await this.rounds('open')).find((r) => r.crewId === me.id);
      if (mine && !roundIsStale(mine, now)) {
        if (mine.buildingId !== buildingId) throw new DataError('conflict', 'Finish the round you have open first');
        round = mine;
        return;
      }
      if (mine) await this.fileRound(mine);
      round = { id: newId('rnd'), buildingId, crewId: me.id, startedAt: now, ...(this.testBuild ? { test: true } : {}) };
      await this.db.settings.put({ id: 'rounds:open', rounds: [...(await this.rounds('open')), round] });
    });
    this.emit({ channel: 'tags' });
    return round;
  }

  async finishRound() {
    const me = await this.needCrew();
    let done: Round | null = null;
    await this.db.transaction('rw', this.db.settings, async () => {
      const mine = (await this.rounds('open')).find((r) => r.crewId === me.id);
      done = mine ? await this.fileRound(mine) : null;
    });
    this.emit({ channel: 'tags' });
    return done;
  }

  /** Changes the list inside a transaction, then tells open screens. */
  private async editCrew(change: (list: CrewRecord[]) => CrewRecord[], profile?: Profile) {
    await this.db.transaction('rw', [this.db.settings, this.db.profiles], async () => {
      await this.db.settings.put({ id: 'crew', list: change(await this.crewRecords()) });
      if (profile) await this.db.profiles.put(profile);
    });
    this.emit({ channel: 'profiles' });
  }

  async addCrew(name: string) {
    await this.need(['admin']);
    const clean = cleanCrewName(name);
    if (!clean) throw new DataError('bad_label', 'A crew member needs a short name');
    const code = newCrewCode();
    const member: CrewMember = { id: newId('crew'), name: clean, addedAt: this.now() };
    const codeHash = await hashCrewCode(code.replace(/-/g, ''));
    await this.editCrew((list) => {
      if (list.some((c) => sameName(c.name, clean))) throw new DataError('conflict', 'That name is on the list already');
      return [...list, { ...member, codeHash }];
    }, { id: member.id, role: 'contractor', displayName: clean, reportCount: 0, live: true, crew: true });
    return { member, code };
  }

  async renewCrewCode(id: string) {
    await this.need(['admin']);
    const code = newCrewCode();
    const codeHash = await hashCrewCode(code.replace(/-/g, ''));
    let member!: CrewMember;
    await this.editCrew((list) => {
      const found = list.find((c) => c.id === id);
      if (!found) throw new DataError('not_found', 'No such crew member');
      member = { id, name: found.name, addedAt: found.addedAt };
      return list.map((c) => (c.id === id ? { ...c, codeHash } : c));
    });
    return { member, code };
  }

  async removeCrew(id: string) {
    await this.need(['admin']);
    await this.editCrew((list) => list.filter((c) => c.id !== id));
  }

  /** Full tag record: admin, the assignee, the reporter, or crew in the tag's zone. */
  private canSeeTag(me: Profile, t: Tag) {
    return me.role === 'admin' || t.assigneeId === me.id || t.reporterId === me.id
      || (me.role === 'contractor' && (me.crew ? !!t.live : t.zoneId === me.zoneId)) || me.role === 'volunteer';
  }

  async getTag(tagId: string) {
    const me = await this.actor();
    const t = await this.getTagRecord(tagId);
    if (!this.canSeeTag(me, t)) throw new DataError('forbidden', 'Not your tag');
    return me.role === 'admin' ? t : forOthers(t);
  }

  async listPhotos(ref: { tagId?: string; dropoffId?: string }) {
    const me = await this.need(['admin', 'contractor', 'volunteer']);
    if (ref.tagId) {
      const t = await this.getTagRecord(ref.tagId);
      if (!this.canSeeTag(me, t)) throw new DataError('forbidden', 'Not your tag');
      return this.db.photos.where('tagId').equals(ref.tagId).toArray();
    }
    if (ref.dropoffId) {
      if (me.role === 'volunteer') throw new DataError('forbidden', 'Crew and admins only');
      return this.db.photos.where('dropoffId').equals(ref.dropoffId).toArray();
    }
    return [];
  }

  // ---------- admin ----------

  async listTags(filter?: { statuses?: Tag['status'][]; ids?: string[] }) {
    await this.need(['admin']);
    const { statuses, ids } = filter ?? {};
    if (ids) return (await this.db.tags.where('id').anyOf(...ids).toArray()).filter((t) => !statuses || statuses.includes(t.status));
    return statuses ? this.db.tags.where('status').anyOf(...statuses).toArray() : this.db.tags.toArray();
  }

  async listDropoffs() { return this.db.dropoffs.toArray(); }
  async listZones() { return withGreenpoint(await this.db.zones.toArray()); }

  async listDropoffLogs(filter?: { dropoffId?: string; period?: Period }) {
    await this.need(['admin']);
    const rows = filter?.dropoffId
      ? await this.db.dropoffLogs.where('dropoffId').equals(filter.dropoffId).toArray()
      : await this.db.dropoffLogs.toArray();
    return rows.filter((l) => !filter?.period || inPeriod(l.at, filter.period)).sort((a, b) => b.at.localeCompare(a.at));
  }

  async listEvents(period?: Period) {
    await this.need(['admin']);
    if (!period) return this.db.events.orderBy('at').toArray();
    return (await this.db.events.where('at').between(period.from, period.to).toArray()).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  }

  async moderate(tagId: string, decision: 'approve' | 'reject', reason?: 'spam' | 'duplicate', rating?: TagRating) {
    const me = await this.need(['admin']);
    const checked = () => ({ checkedAt: this.now(), ...cleanRating(rating) });
    if (decision === 'reject') {
      const rejected = await this.moveTag(tagId, 'rejected', me.id, { meta: reason ? { reason } : undefined, by: 'admin' });
      await this.dropPhotosOf(tagId);
      return rejected;
    }
    // A report that already shows on the map only gets its check mark. One still in review opens now.
    if ((await this.getTagRecord(tagId)).status !== 'reported') return this.noteOnTag(tagId, checked);
    const next = await this.moveTag(tagId, 'open', me.id, { patch: checked });
    await this.notify(await this.onShiftIn(next.zoneId), 'new_tag', { tagId });
    return next;
  }

  /** A rejected report's photo has no further use. If it can't be deleted now, the clean-up job does it within the day. */
  private async dropPhotosOf(tagId: string) {
    try {
      const photos = await this.db.photos.where('tagId').equals(tagId).toArray();
      await this.removePhotoFiles(photos);
      for (const p of photos) await this.db.photos.delete(p.id);
    } catch (e) { console.error('[wsted] photo of a rejected report not deleted yet', e); }
  }

  async markCleaned(tagId: string, after?: { photo: Blob; point?: Point }) {
    const me = await this.need(['admin']);
    const spot = await this.getTagRecord(tagId);
    if (after && !(after.photo instanceof Blob)) throw new DataError('bad_photo', 'That is not a photo');
    const here = after ? cleanPoint(after.point) : null;
    const photo = after ? await this.cleanPhoto('after', after.photo, here ?? spot.point, { tagId }) : null;
    const meta = {
      byAdmin: true,
      ...(photo ? { afterPhoto: true } : {}),
      ...(here ? { distanceM: Math.round(distanceM(here, spot.point)) } : {}),
      ...(here && !withinOnSiteRadius(here, spot.point) ? { locationDisputed: true } : {}),
    };
    // The photo and the cleanup are saved together, or not at all.
    const next = await this.keepingPhoto(photo, () => this.db.transaction('rw', [this.db.tags, this.db.events, this.db.photos], async () => {
      const cleaned = await this.moveTag(tagId, 'cleaned', me.id, {
        by: 'admin',
        patch: (t) => ({ claimedUntil: undefined, checkedAt: t.checkedAt ?? this.now() }),
        meta,
      });
      if (photo) await this.db.photos.add(photo);
      return cleaned;
    }));
    await this.notify([next.reporterId], 'tag_cleaned', { tagId });
    return next;
  }

  async markStillThere(tagId: string) {
    await this.need(['admin']);
    return this.noteOnTag(tagId, (t) => ({ stillThereAt: this.now(), checkedAt: t.checkedAt ?? this.now() }));
  }

  async markTest(tagId: string, test: boolean) {
    await this.need(['admin']);
    return this.db.transaction('rw', this.db.tags, async () => {
      const t = await this.getTagRecord(tagId);
      // Tests and real spots may carry the same number, so changing sides can bring two of them together.
      const others = t.spotNumber === undefined ? [] : await this.db.tags.where('status').anyOf('reported', ...ACTIVE_TAG_STATUSES).toArray();
      if (numberTaken({ ...t, test }, others)) throw new DataError('number_taken', `Number ${t.spotNumber} is on another spot`);
      return this.noteOnTag(tagId, (x) => (test ? { test: true, checkedAt: x.checkedAt ?? this.now() } : { test: false }));
    });
  }

  async getTestSpots(): Promise<TestSpots> {
    await this.need(['admin']);
    const now = this.now();
    const [shown, tags] = await Promise.all([this.testsShown(), this.tagsOnMap(now)]);
    return { shown, count: tags.filter(isTest).length };
  }

  async setTestSpots(shown: boolean) {
    const me = await this.need(['admin']);
    await this.db.settings.put({ id: 'map', showTests: shown === true, changedAt: this.now(), changedBy: me.id });
    this.emit({ channel: 'tags' }); // every open map loads again
  }

  /** Adds to an active tag without moving its status. Reads it again inside the transaction, like moveTag. */
  private async noteOnTag(tagId: string, patch: (t: Tag) => Partial<Tag>): Promise<Tag> {
    let saved!: Tag;
    await this.db.transaction('rw', this.db.tags, async () => {
      const fresh = await this.getTagRecord(tagId);
      if (!ACTIVE_TAG_STATUSES.includes(fresh.status)) throw new DataError('bad_transition', `Tag is already ${fresh.status}`);
      saved = { ...fresh, ...patch(fresh) };
      await this.db.tags.put(saved);
    });
    this.emit({ channel: 'tags', id: tagId });
    return saved;
  }

  private async buildings(): Promise<Building[]> {
    const row = await this.db.settings.get('buildings');
    return row?.id === 'buildings' ? row.list : [];
  }

  async listBuildings() {
    await this.need(['admin']);
    return sortBuildings(await this.buildings());
  }

  async saveBuilding(input: BuildingInput) {
    await this.need(['admin']);
    let saved!: Building;
    await this.db.transaction('rw', this.db.settings, async () => {
      const list = await this.buildings();
      const before = list.find((b) => b.id === input?.id);
      if (input?.id !== undefined && !before) throw new DataError('not_found', 'No such building');
      const next = editBuilding(before, input ?? {}, before?.id ?? newId('bld'));
      if (!next) throw new DataError('bad_label', 'A building needs a short name, and details that fit');
      if (list.some((b) => b.id !== next.id && sameName(b.name, next.name))) throw new DataError('conflict', 'That building is on the list already');
      saved = next;
      await this.db.settings.put({ id: 'buildings', list: [...list.filter((b) => b.id !== saved.id), saved] });
    });
    this.emit({ channel: 'tags' }); // every open admin list shows the name
    return saved;
  }

  async labelSpot(tagId: string, labels: SpotLabels) {
    await this.need(['admin']);
    const { spotNumber, buildingId } = labels ?? {};
    if (spotNumber != null && cleanSpotNumber(spotNumber) === null) throw new DataError('bad_label', `A spot number goes from 1 to ${RULES.maxSpotNumber}`);
    let saved!: Tag;
    await this.db.transaction('rw', [this.db.tags, this.db.settings], async () => {
      if (buildingId != null && !(await this.buildings()).some((b) => b.id === buildingId)) throw new DataError('not_found', 'No such building');
      saved = { ...(await this.getTagRecord(tagId)) };
      if (saved.status === 'rejected') throw new DataError('bad_transition', 'Tag is already rejected');
      if (spotNumber !== undefined) { if (spotNumber === null) delete saved.spotNumber; else saved.spotNumber = spotNumber; }
      if (buildingId !== undefined) { if (buildingId === null) delete saved.buildingId; else saved.buildingId = buildingId; }
      const others = saved.spotNumber === undefined ? [] : await this.db.tags.where('status').anyOf('reported', ...ACTIVE_TAG_STATUSES).toArray();
      if (numberTaken(saved, others)) throw new DataError('number_taken', `Number ${saved.spotNumber} is on another spot here`);
      await this.db.tags.put(saved);
    });
    this.emit({ channel: 'tags', id: tagId });
    return saved;
  }

  async getBuildingReport(buildingId: string, period: string) {
    await this.need(['admin']);
    const days = periodDays(period);
    if (!days) throw new DataError('bad_label', 'A period is a month, 2027-01, or the Monday of a week, 2027-01-04');
    const building = (await this.buildings()).find((b) => b.id === buildingId);
    if (!building) throw new DataError('not_found', 'No such building');
    const tags = await this.db.tags.where('buildingId').equals(buildingId).toArray();
    const events = await this.db.events.where('subjectId').anyOf(...tags.map((t) => t.id)).toArray();
    const months = [...new Set([days.from.slice(0, 7), days.to.slice(0, 7)])];
    const rounds = (await Promise.all(months.map((m) => this.rounds(m)))).flat();
    return computeBuildingReport({ building, period, tags, events, rounds });
  }

  // ---------- handover (1.7) ----------

  private async handovers(): Promise<Handover[]> {
    const row = await this.db.settings.get('handovers');
    return row?.id === 'handovers' ? row.list : [];
  }

  /** What an admin's phone gets: everything but the link's hash. */
  private handoverRow({ link, ...h }: Handover): HandoverRow { return link ? { ...h, link: { expiresAt: link.expiresAt } } : h; }

  /** Reads one again inside the transaction, changes it and saves it. */
  private async editHandover(id: string, change: (h: Handover) => Handover): Promise<HandoverRow> {
    let saved!: Handover;
    await this.db.transaction('rw', this.db.settings, async () => {
      const list = await this.handovers();
      const found = list.find((h) => h.id === id);
      if (!found) throw new DataError('not_found', 'No such handover');
      saved = change(found);
      await this.db.settings.put({ id: 'handovers', list: list.map((h) => (h.id === id ? saved : h)) });
    });
    return this.handoverRow(saved);
  }

  async listHandovers() {
    await this.need(['admin']);
    return (await this.handovers()).map((h) => this.handoverRow(h)).reverse();
  }

  async saveHandover(input: HandoverInput) {
    await this.need(['admin']);
    const details = cleanHandover(input, this.now());
    if (!details) throw new DataError('bad_label', 'A handover needs a company, and details that make sense');
    if (input.id !== undefined) {
      return this.editHandover(input.id, ({ id, buildingId, status, steps, link, ...was }) => ({
        id, buildingId, status, steps, ...details, ...(link && samePermission(was, details) ? { link } : {}),
      }));
    }
    const added: Handover = { id: newId('hand'), buildingId: input.buildingId, ...details, status: 'draft', steps: [{ to: 'draft', at: this.now() }] };
    await this.db.transaction('rw', this.db.settings, async () => {
      if (!(await this.buildings()).some((b) => b.id === input.buildingId)) throw new DataError('not_found', 'No such building');
      await this.db.settings.put({ id: 'handovers', list: [...(await this.handovers()), added] });
    });
    return this.handoverRow(added);
  }

  async setHandoverStatus(id: string, status: HandoverStatus) {
    await this.need(['admin']);
    if (!HANDOVER_STATUSES.includes(status)) throw new DataError('bad_label', 'No such status');
    return this.editHandover(id, (h) => {
      if (h.status === status) return h;
      if (status !== 'draft' && !hasPermission(h)) throw new DataError('no_permission', 'The building has not agreed yet');
      return { ...h, status, steps: [...h.steps, { to: status, at: this.now() }] };
    });
  }

  async makeHandoverLink(id: string) {
    await this.need(['admin']);
    const token = newLinkToken();
    const hash = await hashLinkToken(token);
    const handover = await this.editHandover(id, (h) => {
      if (!hasPermission(h)) throw new DataError('no_permission', 'The building has not agreed yet');
      return { ...h, link: { hash, expiresAt: addMinutes(this.now(), RULES.jobSheetLinkDays * 24 * 60) } };
    });
    return { handover, token };
  }

  async endHandoverLink(id: string) {
    await this.need(['admin']);
    return this.editHandover(id, ({ link: _l, ...h }) => { void _l; return h; });
  }

  async deleteHandover(id: string) {
    await this.need(['admin']);
    await this.db.transaction('rw', this.db.settings, async () => {
      await this.db.settings.put({ id: 'handovers', list: (await this.handovers()).filter((h) => h.id !== id) });
    });
  }

  async getJobSheetPreview(id: string) {
    await this.need(['admin']);
    const h = (await this.handovers()).find((x) => x.id === id);
    if (!h) throw new DataError('not_found', 'No such handover');
    return this.jobSheet(h);
  }

  async getJobSheet(token: string) {
    const hash = isLinkToken(token) ? await hashLinkToken(token) : null;
    const h = hash ? (await this.handovers()).find((x) => x.link?.hash === hash) : undefined;
    if (!h || !linkOpen(h, this.now())) throw new DataError('not_found', 'This link is not on');
    return this.jobSheet(h);
  }

  private async jobSheet(handover: Handover): Promise<JobSheet> {
    const building = (await this.buildings()).find((b) => b.id === handover.buildingId);
    if (!building) throw new DataError('not_found', 'No such building');
    const tags = await this.db.tags.where('buildingId').equals(building.id).toArray();
    const events = await this.db.events.where('subjectId').anyOf(...tags.map((t) => t.id)).toArray();
    const now = this.now();
    const rounds = (await Promise.all(recentMonths(now, 3).map((m) => this.rounds(m)))).flat(); // eight weeks touch three months at most
    const { sheet, withPhotos } = computeJobSheet({ handover, building, tags, events, rounds, now });
    const photos = await this.db.photos.where('tagId').anyOf(...withPhotos.map((w) => w.tagId)).toArray();
    for (const w of withPhotos) {
      for (const kind of ['before', 'after'] as const) {
        const p = w[kind] ? photos.find((x) => x.tagId === w.tagId && x.kind === kind && x.byCrew) : undefined;
        if (p) sheet.spots[w.at][kind] = { ...(p.url ? { url: p.url } : {}), ...(p.blob ? { blob: p.blob } : {}) };
      }
    }
    return sheet;
  }

  async listFeedback(): Promise<FeedbackRow[]> {
    await this.need(['admin']);
    const rows = await this.db.feedback.toArray();
    const people = await this.db.profiles.where('id').anyOf(...new Set(rows.map((f) => f.userId))).toArray();
    const names = new Map(people.map((p) => [p.id, p.displayName]));
    return rows.sort((a, b) => b.at.localeCompare(a.at)).map((f) => ({ ...f, from: names.get(f.userId) ?? 'Unknown phone' }));
  }

  async markFeedbackDone(id: string, done: boolean) {
    await this.need(['admin']);
    const n = await this.db.feedback.where('id').equals(id).modify((f) => { if (done) f.doneAt = this.now(); else delete f.doneAt; });
    if (!n) throw new DataError('not_found', 'No such comment');
    this.emit({ channel: 'feedback' });
  }

  async deleteFeedback(id: string) {
    await this.need(['admin']);
    await this.db.feedback.delete(id);
    this.emit({ channel: 'feedback' });
  }

  async upsertZone(zone: Zone) {
    await this.need(['admin']);
    await this.db.zones.put(zone);
    this.emit({ channel: 'zones', id: zone.id });
    return zone;
  }

  async upsertDropoff(input: Omit<Dropoff, 'status' | 'lastServicedAt'> & { status?: DropoffStatus }) {
    await this.need(['admin']);
    const existing = await this.db.dropoffs.get(input.id);
    // Status never changes here: a new drop-off starts Available, an existing one keeps its status.
    const saved: Dropoff = { ...input, status: existing?.status ?? 'available', lastServicedAt: existing?.lastServicedAt };
    await this.db.dropoffs.put(saved);
    this.emit({ channel: 'dropoffs', id: saved.id });
    return saved;
  }

  async setDropoffStatus(dropoffId: string, status: DropoffStatus) {
    const me = await this.need(['admin']);
    const d = await this.moveDropoff(dropoffId, status, me.id);
    // Admin dispatch (A2): marking a drop-off full alerts the crew on shift in its zone, as a resident report does.
    if (status === 'full') await this.notify(await this.onShiftIn(d.zoneId), 'dropoff_full', { dropoffId: d.id });
    return d;
  }

  async metrics(period: Period, filters?: MetricsFilters): Promise<Metrics> {
    await this.need(['admin']);
    const [tags, events, zones, profiles] = await Promise.all([
      this.db.tags.toArray(), this.db.events.toArray(), this.listZones(), this.db.profiles.toArray(),
    ]);
    return computeMetrics({ tags, events, zones, profiles, period, now: this.now(), zoneId: filters?.zoneId });
  }

  async heatmap(layer: HeatmapLayer, period: Period): Promise<HeatCell[]> {
    await this.need(['admin']);
    const [tags, events] = await Promise.all([this.db.tags.toArray(), this.db.events.toArray()]);
    return computeHeatmap(layer, { tags, events, period });
  }

  async heatmapReport(layer: HeatmapLayer, period: Period): Promise<HeatmapReport> {
    await this.need(['admin']);
    const [tags, events, zones, profiles] = await Promise.all([
      this.db.tags.toArray(), this.db.events.toArray(), this.listZones(), this.db.profiles.toArray(),
    ]);
    const now = this.now();
    const forZone = (zoneId?: string) => computeMetrics({ tags, events, zones, profiles, period, now, zoneId });
    return { cells: computeHeatmap(layer, { tags, events, period }), overall: forZone(), byZone: zones.map((zone) => ({ zone, m: forZone(zone.id) })) };
  }

  async exportCsv(period: Period) {
    await this.need(['admin']);
    const tags = await this.db.tags.where('createdAt').between(period.from, period.to).toArray();
    const logs = await this.db.dropoffLogs.where('at').between(period.from, period.to).toArray();
    const names = new Map((await this.buildings()).map((b) => [b.id, b.name]));
    const lines = [
      'record,id,zone_or_dropoff,status_or_kind,lat,lng,created_or_at,cleaned_at,minutes_to_clean,bags,size,cleaning,test,spot_number,building',
      ...tags.map((t) => ['tag', t.id, t.zoneId, t.status, t.point.lat, t.point.lng, t.createdAt, t.cleanedAt, minutesToClean(t)?.toFixed(0), '', t.size, t.cleaning, isTest(t) ? 'yes' : 'no', t.spotNumber, t.buildingId && names.get(t.buildingId)].map(csvCell).join(',')),
      ...logs.map((l) => ['dropoff_log', l.id, l.dropoffId, l.kind, '', '', l.at, '', '', l.bags, '', '', '', '', ''].map(csvCell).join(',')),
    ];
    return lines.join('\n');
  }

  // ---------- jobs ----------

  async runOverdueScan() {
    const now = this.now();
    const zones = new Map((await this.listZones()).map((z) => [z.id, z]));
    const tags = await this.db.tags.where('status').anyOf('open', 'overdue').toArray();
    const late = tags.filter((t) => t.status === 'overdue').map((t) => t.id);
    const alerts = (await this.db.notifications.where('tagId').anyOf(...late).toArray()).filter((a) => a.type === 'tag_overdue');
    let n = 0;
    for (const t of tags) {
      if (isOverdue(t, zones.get(t.zoneId), now)) {
        try {
          // Re-checked inside the transaction: a tag accepted a moment ago is left alone.
          await this.moveTag(t.id, 'overdue', 'system', { check: (f) => { if (!isOverdue(f, zones.get(f.zoneId), now)) throw new DataError('bad_transition', 'No longer open'); } });
        } catch (e) {
          if (e instanceof DataError && e.code === 'bad_transition') continue;
          throw e;
        }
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
    let n = 0;
    for (const t of claimed) {
      try {
        await this.moveTag(t.id, 'open', 'system', { check: (f) => { if (!claimExpired(f, now)) throw new DataError('bad_transition', 'Claim still held'); }, meta: { claimExpired: true } });
        n++;
      } catch (e) {
        if (!(e instanceof DataError && e.code === 'bad_transition')) throw e;
      }
    }
    return n;
  }

  // ---------- live updates and demo ----------

  subscribe(channel: Channel, handler: (m: ChangeMessage) => void) {
    const l = (m: ChangeMessage) => { if (channel === 'all' || m.channel === channel) handler(m); };
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  }

  /** Allowed on an empty database (first load) or for an admin. Data is generated relative to now. */
  async resetDemo() {
    if ((await this.db.profiles.count()) > 0) await this.need(['admin']);
    const data: SeedData = this.seed
      ? this.seed(this.now())
      : (await import('@/lib/seed')).generateSeed({ now: this.now() });
    const db = this.db;
    await db.transaction('rw', [db.profiles, db.zones, db.tags, db.dropoffs, db.dropoffLogs, db.events, db.photos, db.notifications], async () => {
      // Shared build: real reports, their history, photos and the people who made them survive a reset.
      let keep = { profiles: [] as Profile[], tags: [] as Tag[], events: [] as StatusEvent[], photos: [] as Photo[] };
      if (this.keepLiveOnReset) {
        const tags = (await db.tags.toArray()).filter((t) => t.live);
        const ids = new Set(tags.map((t) => t.id));
        const seedProfileIds = new Set(data.profiles.map((p) => p.id));
        keep = {
          tags,
          profiles: (await db.profiles.toArray()).filter((p) => p.live && !seedProfileIds.has(p.id)),
          events: (await db.events.toArray()).filter((e) => ids.has(e.subjectId)),
          photos: (await db.photos.toArray()).filter((ph) => ph.tagId && ids.has(ph.tagId)),
        };
      }
      await Promise.all([db.profiles, db.zones, db.tags, db.dropoffs, db.dropoffLogs, db.events, db.photos, db.notifications].map((t) => t.clear()));
      await db.profiles.bulkAdd([...data.profiles, ...keep.profiles]);
      await db.zones.bulkAdd(data.zones);
      await db.tags.bulkAdd([...data.tags, ...keep.tags]);
      await db.dropoffs.bulkAdd(data.dropoffs);
      await db.dropoffLogs.bulkAdd(data.dropoffLogs);
      await db.events.bulkAdd([...data.events, ...keep.events]);
      if (keep.photos.length) await db.photos.bulkAdd(keep.photos);
    });
    // In the browser build everything here is this browser's own. In the shared build comments are real people's: they stay.
    if (!this.keepLiveOnReset) {
      await db.feedback.clear();
      const rounds = (await db.settings.toArray()).filter((r) => r.id.startsWith('rounds:')).map((r) => r.id);
      for (const id of ['crew', 'numbers', ...rounds]) await db.settings.delete(id); // the crew's accounts just went
    }
    this.emit({ channel: 'tags' });
    this.emit({ channel: 'dropoffs' });
    this.emit({ channel: 'profiles' });
  }

  async simulate(): Promise<void> {
    throw new DataError('not_implemented', 'Simulate arrives in Phase 3');
  }
}
