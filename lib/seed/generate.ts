// Deterministic Williamsburg seed generator (see docs/SEED-DATA.md).
// Same { now, seed } always yields the same SeedData. All names are fictional.
import type {
  ClosedReason, Dropoff, DropoffStatus, Point, Profile, SeedData, StatusEvent, Tag, TagStatus, TagSurface, Zone,
} from '@/lib/data/types';
import { ZONES } from '@/lib/geo/williamsburg';
import { RULES } from '@/lib/rules/config';
import { zoneFor } from '@/lib/rules/geo';
import { h3For } from '@/lib/rules/h3';
import { transitionDropoff, transitionTag } from '@/lib/rules/stateMachine';
import { createRng, type Rng } from './rng';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const DAYS = 14;

export const DEFAULT_SEED = 20261208;

/** Fixed New York standard offset. The demo window is December, so no DST shift is applied. */
const LOCAL_OFFSET_MS = -5 * HOUR;

/** Regular street spacing used to snap points onto avenues and east-west streets. */
export const STREET_GRID = { lat0: 40.703, latStep: 0.00115, lng0: -73.9675, lngStep: 0.00165 } as const;

/** Keeps generated points clear of zone edges. */
const EDGE = 0.0004;
const BAG_CAPACITY = 10;
const REJECT_RATE = 0.02;
const NOT_CLEANABLE_RATE = 0.03;
const LATE_ASSIGN_RATE = 0.03;

/** Reports by local hour (index 0 to 23). Peaks at 7 to 9am and 6 to 9pm. */
const HOUR_WEIGHTS = [
  0.15, 0.1, 0.05, 0.05, 0.1, 0.25, 0.6, 1.0, 1.0, 0.7, 0.4, 0.3,
  0.35, 0.3, 0.3, 0.35, 0.5, 0.8, 1.0, 1.0, 0.9, 0.6, 0.35, 0.2,
];

interface ZoneParams {
  weight: number;
  /** Minutes from report to assignment. */
  assign: [number, number];
  /** Minutes from assignment to cleaned (or not cleanable). */
  workMean: number;
  workSd: number;
  volunteerShare: number;
  contractorId: string;
}

/** South Side work times are longer, so it cleans fewer tags within 6 h and falls below the on-time target. */
const ZONE_PARAMS: Record<string, ZoneParams> = {
  waterfront: { weight: 0.18, assign: [10, 80], workMean: 70, workSd: 30, volunteerShare: 0.5, contractorId: 'contractor-4' },
  'north-side': { weight: 0.3, assign: [8, 70], workMean: 55, workSd: 25, volunteerShare: 0.15, contractorId: 'contractor-1' },
  'south-side': { weight: 0.3, assign: [15, 120], workMean: 240, workSd: 95, volunteerShare: 0.15, contractorId: 'contractor-2' },
  'east-williamsburg': { weight: 0.22, assign: [10, 90], workMean: 80, workSd: 35, volunteerShare: 0.15, contractorId: 'contractor-3' },
};
const ZONE_ORDER = ['waterfront', 'north-side', 'south-side', 'east-williamsburg'];
const ZONE_WEIGHTS = ZONE_ORDER.map((id) => ZONE_PARAMS[id].weight);

const SURFACES: TagSurface[] = ['sidewalk', 'tree_pit', 'grass', 'curb'];
const SURFACE_WEIGHTS = [0.6, 0.2, 0.1, 0.1];
const CLOSED_REASONS: ClosedReason[] = ['not_found', 'inaccessible', 'hazardous'];
const CLOSED_NOTES: Record<ClosedReason, string> = {
  not_found: 'Crew could not locate the spot on arrival',
  inaccessible: 'Access blocked by construction fencing',
  hazardous: 'Unsafe surface, referred to the zone lead',
};

/** Residents 1 to 37 report in a skewed way; 38 to 40 are new reporters awaiting moderation. */
const MAIN_RESIDENTS = Array.from({ length: 37 }, (_, i) => `resident-${i + 1}`);
const MAIN_RESIDENT_WEIGHTS = MAIN_RESIDENTS.map((_, i) => 1 / Math.pow(i + 1, 0.6));
const NEW_RESIDENTS = ['resident-38', 'resident-39', 'resident-40'];

const FIRST_NAMES = [
  'Maya', 'Jonah', 'Priya', 'Luis', 'Hana', 'Tomas', 'Ada', 'Eli', 'Noor', 'Sam', 'Rosa', 'Kofi', 'Lena', 'Omar',
  'Ines', 'Felix', 'Imani', 'Theo', 'Yara', 'Marco', 'Dana', 'Ravi', 'Clara', 'Keanu', 'Mina', 'Oscar', 'Zara',
  'Bea', 'Hugo', 'Lila', 'Nico', 'Sofia', 'Idris', 'Pia', 'Arjun', 'Greta', 'Wren', 'Cruz', 'June', 'Ezra',
];
const LAST_INITIALS = 'BCDFGHJKLMNPRSTVWY';

interface DropoffSpec {
  id: string;
  name: string;
  zoneId: string;
  lat: number;
  lng: number;
  mode: 'normal' | 'full' | 'out';
}

/** Intersections are approximate and only label the grid points. */
const DROPOFF_SPECS: DropoffSpec[] = [
  { id: 'dropoff-1', name: 'Kent Ave & N 3rd St', zoneId: 'waterfront', lat: 40.718, lng: -73.964, mode: 'normal' },
  { id: 'dropoff-2', name: 'N 9th St & Driggs Ave', zoneId: 'north-side', lat: 40.72, lng: -73.954, mode: 'full' },
  { id: 'dropoff-3', name: 'Bedford Ave & N 6th St', zoneId: 'north-side', lat: 40.717, lng: -73.9575, mode: 'normal' },
  { id: 'dropoff-4', name: 'Berry St & S 4th St', zoneId: 'south-side', lat: 40.7085, lng: -73.9576, mode: 'normal' },
  { id: 'dropoff-5', name: 'Bedford Ave & S 3rd St', zoneId: 'south-side', lat: 40.7065, lng: -73.956, mode: 'out' },
  { id: 'dropoff-6', name: 'Graham Ave & Grand St', zoneId: 'east-williamsburg', lat: 40.7105, lng: -73.944, mode: 'normal' },
];

interface DropoffPlan {
  /** Residents may drop bags before this time. */
  dropEnd: number;
  /** Scheduled services are capped at this time. */
  serviceCap: number;
  /** Services later than this are skipped, so the drop-off stays full. */
  serviceUntil: number;
  finalTo: DropoffStatus | null;
  finalAt: number;
}

const PLANS: Record<DropoffSpec['mode'], (now: number) => DropoffPlan> = {
  normal: (now) => ({ dropEnd: now - 6 * HOUR, serviceCap: now - 30 * MIN, serviceUntil: Infinity, finalTo: null, finalAt: 0 }),
  full: (now) => ({ dropEnd: now - 2 * HOUR, serviceCap: Infinity, serviceUntil: now - 30 * HOUR, finalTo: 'full', finalAt: now - 2 * HOUR }),
  out: (now) => ({ dropEnd: now - 2.5 * DAY, serviceCap: Infinity, serviceUntil: now - 2.5 * DAY, finalTo: 'out_of_service', finalAt: now - 2.5 * DAY }),
};

type Trail = { tag: Tag; events: StatusEvent[] };

interface LogDraft {
  dropoffId: string;
  userId: string;
  kind: 'drop' | 'full_report' | 'serviced';
  bags: number;
  atMs: number;
}

// Helpers

const iso = (ms: number) => new Date(ms).toISOString();
const roundSec = (ms: number) => Math.round(ms / 1000) * 1000;
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const pad = (n: number, width: number) => String(n).padStart(width, '0');
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function zoneById(id: string): Zone {
  const zone = ZONES.find((z) => z.id === id);
  if (!zone) throw new Error(`seed: unknown zone ${id}`);
  return zone;
}

function bounds(zone: Zone) {
  const xs = zone.polygon.map((p) => p[0]);
  const ys = zone.polygon.map((p) => p[1]);
  return { west: Math.min(...xs), east: Math.max(...xs), south: Math.min(...ys), north: Math.max(...ys) };
}

const gridIndexRange = (lo: number, hi: number, origin: number, step: number): [number, number] => [
  Math.ceil((lo - origin) / step),
  Math.floor((hi - origin) / step),
];
const gridValue = (k: number, origin: number, step: number) => round6(origin + k * step);
const snapLat = (lat: number) => gridValue(Math.round((lat - STREET_GRID.lat0) / STREET_GRID.latStep), STREET_GRID.lat0, STREET_GRID.latStep);
const snapLng = (lng: number) => gridValue(Math.round((lng - STREET_GRID.lng0) / STREET_GRID.lngStep), STREET_GRID.lng0, STREET_GRID.lngStep);

const personName = (rng: Rng) => `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_INITIALS.split(''))}.`;

/** Local-time-weighted instant inside [start, end). */
function sampleTime(rng: Rng, start: number, end: number): number {
  for (;;) {
    const t = start + rng.next() * (end - start);
    const hour = new Date(t + LOCAL_OFFSET_MS).getUTCHours();
    if (rng.next() < HOUR_WEIGHTS[hour]) return roundSec(t);
  }
}

/** A point on an east-west street or on an avenue, inside the zone rectangle. */
function randomPoint(rng: Rng, zone: Zone): Point {
  const b = bounds(zone);
  const accuracyM = rng.int(5, 25);
  if (rng.chance(0.5)) {
    const [kLo, kHi] = gridIndexRange(b.south + EDGE, b.north - EDGE, STREET_GRID.lat0, STREET_GRID.latStep);
    return { lat: gridValue(rng.int(kLo, kHi), STREET_GRID.lat0, STREET_GRID.latStep), lng: round6(rng.range(b.west + EDGE, b.east - EDGE)), accuracyM };
  }
  const [kLo, kHi] = gridIndexRange(b.west + EDGE, b.east - EDGE, STREET_GRID.lng0, STREET_GRID.lngStep);
  return { lat: round6(rng.range(b.south + EDGE, b.north - EDGE)), lng: gridValue(rng.int(kLo, kHi), STREET_GRID.lng0, STREET_GRID.lngStep), accuracyM };
}

/** Repeat hot spots: the park edge of North Side, and a block of Berry Street in South Side. */
function hotspotPoint(rng: Rng, which: 'park' | 'berry'): Point {
  if (which === 'park') {
    return {
      lat: gridValue(Math.round((40.7205 - STREET_GRID.lat0) / STREET_GRID.latStep), STREET_GRID.lat0, STREET_GRID.latStep),
      lng: round6(rng.range(-73.9525, -73.9485)),
      accuracyM: rng.int(5, 25),
    };
  }
  return {
    lat: round6(rng.range(40.7055, 40.71)),
    lng: gridValue(Math.round((-73.9576 - STREET_GRID.lng0) / STREET_GRID.lngStep), STREET_GRID.lng0, STREET_GRID.lngStep),
    accuracyM: rng.int(5, 25),
  };
}

// Tag trails

function startTrail(rng: Rng, point: Point, createdMs: number, reporterId: string): Trail {
  const zone = zoneFor(point, ZONES);
  if (!zone) throw new Error('seed: generated point outside every zone');
  const tag: Tag = {
    id: 'tmp',
    point,
    h3: h3For(point),
    zoneId: zone.id,
    status: 'reported',
    size: rng.chance(0.3) ? 'large' : 'small',
    surface: rng.weighted(SURFACES, SURFACE_WEIGHTS),
    reporterId,
    createdAt: iso(createdMs),
    duplicateCount: rng.chance(0.1) ? rng.int(1, 2) : 0,
  };
  return {
    tag,
    events: [{ id: 'tmp', subject: 'tag', subjectId: 'tmp', actorId: reporterId, from: null, to: 'reported', at: tag.createdAt }],
  };
}

function move(trail: Trail, to: TagStatus, actorId: string, atMs: number): void {
  const { tag, event } = transitionTag(trail.tag, to, actorId, iso(atMs));
  trail.tag = tag;
  trail.events.push(event);
}

const pickResident = (rng: Rng) => rng.weighted(MAIN_RESIDENTS, MAIN_RESIDENT_WEIGHTS);
const pickZone = (rng: Rng) => zoneById(rng.weighted(ZONE_ORDER, ZONE_WEIGHTS));

/** A historical report that ends cleaned, not cleanable, or rejected. Null when the timing would run past now. */
function buildHistorical(rng: Rng, point: Point, createdMs: number, reporterId: string, nowMs: number): Trail | null {
  const trail = startTrail(rng, point, createdMs, reporterId);
  const zoneId = trail.tag.zoneId;
  const params = ZONE_PARAMS[zoneId];
  const roll = rng.next();

  if (roll < REJECT_RATE) {
    move(trail, 'rejected', 'admin', createdMs + rng.int(5, 180) * MIN);
    trail.tag = { ...trail.tag, closedNote: 'Photo did not show a cleanable spot' };
    return trail;
  }

  const assignMin = rng.chance(LATE_ASSIGN_RATE) ? rng.int(365, 420) : rng.int(params.assign[0], params.assign[1]);
  const workMin = clamp(Math.round(rng.normal(params.workMean, params.workSd)), 15, 600);
  const assignedMs = createdMs + assignMin * MIN;
  const doneMs = assignedMs + workMin * MIN;
  if (doneMs > nowMs - 20 * MIN) return null;

  const assignee = rng.chance(params.volunteerShare) ? `volunteer-${rng.int(1, 8)}` : params.contractorId;
  const onSiteMs = assignedMs + Math.floor(workMin / 4) * MIN;

  move(trail, 'open', 'admin', createdMs + 2 * MIN);
  if (assignMin > RULES.overdueMinutes) move(trail, 'overdue', 'system', createdMs + RULES.overdueMinutes * MIN);
  move(trail, 'assigned', assignee, assignedMs);
  trail.tag = { ...trail.tag, assigneeId: assignee };

  if (roll < REJECT_RATE + NOT_CLEANABLE_RATE) {
    if (rng.chance(0.5)) move(trail, 'on_site', assignee, onSiteMs);
    move(trail, 'not_cleanable', assignee, doneMs);
    const reason = rng.pick(CLOSED_REASONS);
    trail.tag = { ...trail.tag, closedReason: reason, closedNote: CLOSED_NOTES[reason] };
  } else {
    move(trail, 'on_site', assignee, onSiteMs);
    move(trail, 'cleaned', assignee, doneMs);
  }
  return trail;
}

function hotspotAndRandomTrails(rng: Rng, nowMs: number): Trail[] {
  const trails: Trail[] = [];
  for (let k = DAYS; k >= 1; k--) {
    const winStart = nowMs - k * DAY;
    const winEnd = winStart + DAY;

    const place = (pointFor: () => Point) => {
      for (let attempt = 0; attempt < 12; attempt++) {
        const createdMs = sampleTime(rng, winStart, winEnd);
        const trail = buildHistorical(rng, pointFor(), createdMs, pickResident(rng), nowMs);
        if (trail) {
          trails.push(trail);
          return;
        }
      }
    };

    let remaining = rng.int(25, 40);
    if (rng.chance(0.85)) {
      place(() => hotspotPoint(rng, 'park'));
      remaining--;
    }
    if (rng.chance(0.8)) {
      place(() => hotspotPoint(rng, 'berry'));
      remaining--;
    }
    for (let i = 0; i < remaining; i++) place(() => randomPoint(rng, pickZone(rng)));
  }
  return trails;
}

/** Tags open at reset. Counts: 3 reported, 6 open, 3 overdue, 3 assigned (one a volunteer claim), 1 on site. */
function activeTrails(rng: Rng, nowMs: number): Trail[] {
  const ago = (min: number) => nowMs - min * MIN;
  const out: Trail[] = [];

  for (const reporter of NEW_RESIDENTS) {
    out.push(startTrail(rng, randomPoint(rng, pickZone(rng)), ago(rng.int(10, 60)), reporter));
  }

  for (let i = 0; i < 6; i++) {
    const trail = startTrail(rng, randomPoint(rng, pickZone(rng)), ago(rng.int(15, 300)), pickResident(rng));
    move(trail, 'open', 'admin', Date.parse(trail.tag.createdAt) + 2 * MIN);
    out.push(trail);
  }

  for (let i = 0; i < 3; i++) {
    const createdMs = ago(rng.int(420, 900));
    const trail = startTrail(rng, randomPoint(rng, pickZone(rng)), createdMs, pickResident(rng));
    move(trail, 'open', 'admin', createdMs + 2 * MIN);
    move(trail, 'overdue', 'system', createdMs + (RULES.overdueMinutes + rng.int(1, 20)) * MIN);
    out.push(trail);
  }

  const claimTrail = startTrail(rng, randomPoint(rng, zoneById('waterfront')), ago(rng.int(60, 200)), pickResident(rng));
  move(claimTrail, 'open', 'admin', Date.parse(claimTrail.tag.createdAt) + 2 * MIN);
  const volunteer = `volunteer-${rng.int(1, 8)}`;
  move(claimTrail, 'assigned', volunteer, ago(10));
  claimTrail.tag = { ...claimTrail.tag, assigneeId: volunteer, claimedUntil: iso(nowMs + (RULES.claimHoldMinutes - 10) * MIN) };
  out.push(claimTrail);

  const northTrail = startTrail(rng, randomPoint(rng, zoneById('north-side')), ago(120), pickResident(rng));
  move(northTrail, 'open', 'admin', Date.parse(northTrail.tag.createdAt) + 2 * MIN);
  move(northTrail, 'assigned', 'contractor-1', ago(45));
  northTrail.tag = { ...northTrail.tag, assigneeId: 'contractor-1' };
  out.push(northTrail);

  const southAssigned = startTrail(rng, randomPoint(rng, zoneById('south-side')), ago(90), pickResident(rng));
  move(southAssigned, 'open', 'admin', Date.parse(southAssigned.tag.createdAt) + 2 * MIN);
  move(southAssigned, 'assigned', 'contractor-2', ago(30));
  southAssigned.tag = { ...southAssigned.tag, assigneeId: 'contractor-2' };
  out.push(southAssigned);

  const onSite = startTrail(rng, randomPoint(rng, zoneById('south-side')), ago(180), pickResident(rng));
  move(onSite, 'open', 'admin', Date.parse(onSite.tag.createdAt) + 2 * MIN);
  move(onSite, 'assigned', 'contractor-2', ago(100));
  move(onSite, 'on_site', 'contractor-2', ago(80));
  onSite.tag = { ...onSite.tag, assigneeId: 'contractor-2' };
  out.push(onSite);

  return out;
}

// Profiles

function buildProfiles(rng: Rng): Profile[] {
  const profiles: Profile[] = [{ id: 'admin', role: 'admin', displayName: 'Demo Admin', reportCount: 0 }];
  const contractors: Array<[string, string, boolean]> = [
    ['contractor-1', 'north-side', true],
    ['contractor-2', 'south-side', true],
    ['contractor-3', 'east-williamsburg', false],
    ['contractor-4', 'waterfront', false],
  ];
  for (const [id, zoneId, onShift] of contractors) {
    profiles.push({ id, role: 'contractor', displayName: personName(rng), zoneId, onShift, reportCount: 0 });
  }
  for (let i = 1; i <= 8; i++) {
    profiles.push({ id: `volunteer-${i}`, role: 'volunteer', displayName: personName(rng), volunteerRadiusM: rng.int(200, 400), reportCount: 0 });
  }
  for (let i = 1; i <= 40; i++) {
    profiles.push({ id: `resident-${i}`, role: 'resident', displayName: personName(rng), reportCount: 0 });
  }
  return profiles;
}

// Drop-offs

function buildDropoffs(rng: Rng, nowMs: number) {
  const startMs = nowMs - DAYS * DAY;
  const dropoffs: Dropoff[] = [];
  const events: StatusEvent[] = [];
  const logs: LogDraft[] = [];

  for (const spec of DROPOFF_SPECS) {
    const point: Point = { lat: snapLat(spec.lat), lng: snapLng(spec.lng) };
    if (zoneFor(point, ZONES)?.id !== spec.zoneId) throw new Error(`seed: ${spec.id} is outside ${spec.zoneId}`);

    const plan = PLANS[spec.mode](nowMs);
    const count = Math.round((rng.int(3, 6) * (plan.dropEnd - 10 * MIN - startMs)) / DAY);
    const drops = Array.from({ length: count }, () => sampleTime(rng, startMs, plan.dropEnd - 10 * MIN)).sort((a, b) => a - b);

    let dropoff: Dropoff = { id: spec.id, name: spec.name, point, zoneId: spec.zoneId, status: 'available' };
    const dEvents: StatusEvent[] = [
      { id: 'tmp', subject: 'dropoff', subjectId: spec.id, actorId: 'admin', from: null, to: 'available', at: iso(startMs) },
    ];
    const apply = (to: DropoffStatus, actorId: string, atMs: number, meta?: Record<string, unknown>) => {
      const r = transitionDropoff(dropoff, to, actorId, iso(atMs), meta);
      dropoff = r.dropoff;
      dEvents.push(r.event);
    };

    const contractorId = ZONE_PARAMS[spec.zoneId].contractorId;
    let bags = 0;
    let lastUser = 'resident-1';
    let serviceAt: number | undefined;
    let i = 0;

    for (;;) {
      const nextDrop = i < drops.length ? drops[i] : Infinity;
      const nextService = serviceAt ?? Infinity;
      if (nextDrop === Infinity && nextService === Infinity) break;

      if (nextService <= nextDrop) {
        logs.push({ dropoffId: spec.id, userId: contractorId, kind: 'serviced', bags, atMs: nextService });
        apply('available', contractorId, nextService, { bags });
        bags = 0;
        serviceAt = undefined;
        continue;
      }

      const t = drops[i++];
      if (dropoff.status !== 'available') continue;
      lastUser = `resident-${rng.int(1, 40)}`;
      const b = rng.weighted([1, 2, 3], [0.45, 0.35, 0.2]);
      logs.push({ dropoffId: spec.id, userId: lastUser, kind: 'drop', bags: b, atMs: t });
      bags += b;

      if (bags >= BAG_CAPACITY) {
        logs.push({ dropoffId: spec.id, userId: lastUser, kind: 'full_report', bags: 0, atMs: t + MIN });
        apply('full', lastUser, t + MIN);
        const s = Math.min(t + MIN + rng.range(3, 9) * HOUR, plan.serviceCap);
        serviceAt = s <= plan.serviceUntil ? s : undefined;
      }
    }

    if (plan.finalTo === 'full' && dropoff.status === 'available') {
      logs.push({ dropoffId: spec.id, userId: lastUser, kind: 'full_report', bags: 0, atMs: plan.finalAt });
      apply('full', lastUser, plan.finalAt);
    }
    if (plan.finalTo === 'out_of_service') apply('out_of_service', 'admin', plan.finalAt);

    dEvents.forEach((e, n) => {
      e.id = `ev_${spec.id}_${n}`;
    });
    dropoffs.push(dropoff);
    events.push(...dEvents);
  }

  return { dropoffs, events, logs };
}

// Assembly

const compareEvents = (a: StatusEvent, b: StatusEvent) =>
  Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function generateSeed(opts: { now: string; seed?: number }): SeedData {
  const nowMs = Date.parse(opts.now);
  if (!Number.isFinite(nowMs)) throw new Error(`generateSeed: invalid now "${opts.now}"`);
  const rng = createRng(opts.seed ?? DEFAULT_SEED);

  const profiles = buildProfiles(rng);
  const trails = [...hotspotAndRandomTrails(rng, nowMs), ...activeTrails(rng, nowMs)];
  trails.sort((a, b) => Date.parse(a.tag.createdAt) - Date.parse(b.tag.createdAt));

  const tags: Tag[] = [];
  const tagEvents: StatusEvent[] = [];
  trails.forEach((trail, i) => {
    const id = `tag-${pad(i + 1, 4)}`;
    tags.push({ ...trail.tag, id });
    trail.events.forEach((e, n) => {
      const event: StatusEvent = { ...e, id: `ev_${id}_${n}`, subjectId: id };
      if (event.meta === undefined) delete event.meta;
      tagEvents.push(event);
    });
  });

  const reportCounts = new Map<string, number>();
  for (const tag of tags) reportCounts.set(tag.reporterId, (reportCounts.get(tag.reporterId) ?? 0) + 1);
  for (const profile of profiles) profile.reportCount = reportCounts.get(profile.id) ?? 0;

  const { dropoffs, events: dropEvents, logs } = buildDropoffs(rng, nowMs);

  logs.sort((a, b) => a.atMs - b.atMs || (a.dropoffId < b.dropoffId ? -1 : a.dropoffId > b.dropoffId ? 1 : 0));
  const dropoffLogs = logs.map((log, i) => ({
    id: `dlog-${pad(i + 1, 4)}`,
    dropoffId: log.dropoffId,
    userId: log.userId,
    kind: log.kind,
    bags: log.bags,
    at: iso(log.atMs),
  }));

  const events = [...tagEvents, ...dropEvents].sort(compareEvents);

  return {
    zones: ZONES.map((z) => ({ ...z, polygon: z.polygon.map((p) => [p[0], p[1]] as [number, number]) })),
    profiles,
    dropoffs,
    tags,
    events,
    dropoffLogs,
  };
}
