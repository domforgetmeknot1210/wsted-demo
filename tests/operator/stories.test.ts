// Operator stories C1–C7 and V1–V3: the role split, the 25 m checks, the in-app banner, V3 nearby alerts.
import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalStore } from '@/lib/data/LocalStore';
import { DataError } from '@/lib/data/errors';
import type { SeedData, Tag } from '@/lib/data/types';
import { ZONES } from '@/lib/geo/williamsburg';
import { h3For } from '@/lib/rules/geo';
import { RULES } from '@/lib/rules/config';
import { AlertBanner } from '@/components/operator/AlertBanner';
import { Notice } from '@/components/operator/Notice';
import {
  LOCATION_FAILED, LocationError, NO_LOCATION_TITLE, checkOnSite, errorMessage, newNearbyTags, notificationBanner, nearbyBanner, shiftCopy, visibleAlerts,
} from '@/components/operator/helpers';
import { btnPrimary, btnSecondary, chip } from '@/components/operator/ui';

const T0 = '2026-12-07T12:00:00.000Z';
const OLD = { lat: 40.7175, lng: -73.9560 };
const NEW_SPOT = { lat: 40.7178, lng: -73.9562 }; // about 35 m from OLD, inside a volunteer's radius
const HERE = { lat: 40.7176, lng: -73.9561, accuracyM: 5 };

const fixture = (): SeedData => ({
  zones: ZONES,
  profiles: [
    { id: 'admin', role: 'admin', displayName: 'Ada', reportCount: 0 },
    { id: 'res', role: 'resident', displayName: 'Rae', reportCount: 5 },
    { id: 'con', role: 'contractor', displayName: 'Cal', zoneId: 'north-side', onShift: true, reportCount: 0 },
    { id: 'con-off', role: 'contractor', displayName: 'Off', zoneId: 'north-side', onShift: false, reportCount: 0 },
    { id: 'vol', role: 'volunteer', displayName: 'Val', volunteerRadiusM: 300, reportCount: 0 },
  ],
  dropoffs: [],
  tags: [{ id: 'old', point: OLD, h3: h3For(OLD), zoneId: 'north-side', status: 'open', reporterId: 'res', createdAt: '2026-12-07T04:00:00.000Z', duplicateCount: 0 }],
  events: [],
  dropoffLogs: [],
});

let store: LocalStore;
beforeEach(async () => {
  store = new LocalStore({ dbName: `op-${Math.random()}`, now: () => T0, seed: fixture, sessionKey: 'k' });
  await store.resetDemo();
});
afterEach(async () => { await store.destroy(); });

describe('C1 shift toggle reflects the stored state', () => {
  it('a contractor seeded on shift opens already on', async () => {
    const seeded = new LocalStore({ dbName: `seed-${Math.random()}`, sessionKey: 'k2' });
    await seeded.resetDemo();
    const me = await seeded.signInAs('contractor-1');
    expect(shiftCopy(me).on).toBe(true);
    expect(shiftCopy(me).title).toBe('On shift');
    expect(shiftCopy((await seeded.signInAs('contractor-3'))).title).toBe('Off shift');
    await seeded.destroy();
  });
  it('the toggle writes through the store and survives a reload', async () => {
    await store.signInAs('con');
    expect(shiftCopy(await store.setShift(false)).on).toBe(false);
    expect(shiftCopy((await store.whoami())!).on).toBe(false);
    expect(shiftCopy(await store.setShift(true)).on).toBe(true);
  });
});

describe('C2 queue and C3 alerts: contractors only', () => {
  it('a contractor on shift gets the new-tag alert in the store; the banner shows it without push', async () => {
    await store.signInAs('res');
    await store.createTag({ point: NEW_SPOT });
    await store.signInAs('con');
    const alerts = visibleAlerts('contractor', await store.listNotifications()).map(notificationBanner);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].title).toBe('New tag in your zone');
    const html = renderToStaticMarkup(createElement(AlertBanner, { alerts, nowMs: Date.parse(T0), onRead: () => {} }));
    expect(html).toContain('New tag in your zone');
    expect(html).toContain('role="alert"');
  });
  it('overdue alerts carry the word Overdue, not only the colour', async () => {
    const html = renderToStaticMarkup(createElement(AlertBanner, {
      alerts: [{ id: 'a', title: 'Tag overdue', overdue: true, href: '/op/job/t', at: T0 }], nowMs: Date.parse(T0), onRead: () => {},
    }));
    expect(html).toContain('>Overdue');
  });
  it('volunteers never get dispatches or overdue alerts, whatever is in the store', async () => {
    await store.signInAs('admin');
    await store.assignTag('old', 'con'); // dispatch
    await store.signInAs('vol');
    expect(await store.listNotifications()).toEqual([]);
    expect(visibleAlerts('volunteer', [{ id: '1', userId: 'vol', type: 'tag_overdue', at: T0, tagId: 'old' }])).toEqual([]);
  });
});

describe('V1 volunteers need a location', () => {
  it('no location, no tags; with one, the tags in radius', async () => {
    await store.signInAs('vol');
    expect(await store.listQueue()).toEqual([]);
    expect((await store.listQueue(HERE)).map((i) => i.tag?.id)).toEqual(['old']);
  });
  it('the empty state says what to do', () => {
    expect(NO_LOCATION_TITLE).toBe('Turn on location (or use demo location) to see nearby tags');
  });
});

describe('V3 nearby alerts', () => {
  it('the store sends volunteers nothing, so alerts are built from queue + change events', async () => {
    await store.signInAs('res');
    const changes: string[] = [];
    const off = store.subscribe('tags', (m) => changes.push(m.channel));
    await store.createTag({ point: NEW_SPOT });
    off();
    expect(changes.length).toBeGreaterThan(0);
    await store.signInAs('vol');
    expect(await store.listNotifications()).toEqual([]);
  });
  it('alerts only for tags that arrive after the baseline, never for ones already seen or already mine', async () => {
    await store.signInAs('vol');
    const before = await store.listQueue(HERE);
    const seen = new Set(before.flatMap((i) => (i.tag ? [i.tag.id] : [])));
    expect(newNearbyTags(seen, before, 'vol')).toEqual([]);

    await store.signInAs('res');
    const created = await store.createTag({ point: NEW_SPOT });
    await store.signInAs('vol');
    const after = await store.listQueue(HERE);
    const fresh = newNearbyTags(seen, after, 'vol');
    expect(fresh.map((t) => t.id)).toEqual([created.id]);

    const banner = nearbyBanner({ tag: fresh[0], distanceM: after.find((i) => i.tag?.id === created.id)?.distanceM }, T0);
    expect(banner.title).toMatch(/^New tag nearby, \d+ m away$/);
    expect(banner.overdue).toBe(false);
    expect(banner.href).toBe(`/op/job/${created.id}`);

    const mine = { ...fresh[0], assigneeId: 'vol' } as Tag;
    expect(newNearbyTags(new Set(), [{ kind: 'tag', tag: mine, ageMinutes: 1 }], 'vol')).toEqual([]);
  });
  it('an overdue tag is announced as an ordinary new tag, without the word overdue', () => {
    const t = { ...fixture().tags[0], status: 'overdue' as const };
    const [hit] = newNearbyTags(new Set(), [{ kind: 'tag', tag: t, ageMinutes: 400, distanceM: 40 }], 'vol');
    expect(nearbyBanner({ tag: hit, distanceM: 40 }, T0).title.toLowerCase()).not.toContain('overdue');
  });
});

describe('25 m checks show the measured distance on failure', () => {
  it('the check passes inside and fails outside, both with a distance', () => {
    expect(checkOnSite(HERE, OLD)).toMatchObject({ ok: true });
    const far = checkOnSite(NEW_SPOT, { lat: OLD.lat - 0.001, lng: OLD.lng });
    expect(far.ok).toBe(false);
    expect(far.distanceM).toBeGreaterThan(RULES.onSiteRadiusM);
    expect(errorMessage(new DataError('too_far', 'x', { distanceM: far.distanceM }))).toContain(`${far.distanceM} m`);
  });
  it('the store refuses arrive from far away with the distance in the error detail', async () => {
    await store.signInAs('con');
    await store.assignTag('old', 'con');
    try { await store.arrive('old', { lat: OLD.lat + 0.001, lng: OLD.lng }); throw new Error('should have refused'); } catch (e) {
      expect((e as DataError).code).toBe('too_far');
      expect(errorMessage(e)).toMatch(/You are \d+ m away/);
    }
  });
});

describe('errors', () => {
  it('say words by code, never the raw message', () => {
    expect(errorMessage(new DataError('forbidden', 'Needs role admin'))).not.toContain('admin');
    expect(errorMessage(new DataError('not_implemented', 'No photo sanitizer configured'))).toBe('Something went wrong. Try again.');
    expect(errorMessage(new Error('boom: stack trace'))).toBe('Something went wrong. Try again.');
    expect(errorMessage(new LocationError())).toBe(LOCATION_FAILED);
  });
  it('the error notice has a word and an icon, and no overdue colour', () => {
    const html = renderToStaticMarkup(createElement(Notice, { kind: 'error' }, 'No.'));
    expect(html).toContain('Problem');
    expect(html).toContain('>!<');
    expect(html).not.toContain('overdue');
  });
});

// ---- Source rules --------------------------------------------------------------------------------

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}
const files = [...sourceFiles('components/operator'), ...sourceFiles('app/(operator)')];
const read = (f: string) => readFileSync(f, 'utf8');

describe('operator source rules', () => {
  it('screens go through the DataStore: no Dexie, LocalStore or IndexedDB', () => {
    for (const f of files) expect(read(f), f).not.toMatch(/from 'dexie'|LocalStore|indexedDB|lib\/data\/(?!DataStore|types|errors|index)/);
  });
  it('no raw error messages on screen', () => {
    for (const f of files) expect(read(f), f).not.toMatch(/\.message\b/);
  });
  it('the banner and alerts never depend on web push', () => {
    for (const f of files) expect(read(f), f).not.toMatch(/Notification\.|PushManager|serviceWorker|pushManager/);
  });
  it('one demo flag, one demo location, one set of status words', () => {
    for (const f of files) {
      const src = read(f);
      expect(src, f).not.toMatch(/NEXT_PUBLIC_DEMO_MODE|wsted\.demoPoint|DEMO_TOOLS|const TAG_WORDS|const SURFACE_WORDS|const SIZE_WORDS/);
      expect(src, f).not.toMatch(/function demoPointNear|DEMO_OFFSET_M\s*=/);
    }
  });
  it('orange is only for overdue: only the overdue mark, row, banner and job label use it', () => {
    const mayUse = ['Mark.tsx', 'QueueRow.tsx', 'AlertBanner.tsx', 'JobView.tsx'];
    for (const f of files) {
      const uses = /(text|border|bg)-overdue/.test(read(f));
      expect(uses, f).toBe(mayUse.some((n) => f.endsWith(n)));
    }
    // JobView: the only orange is the contractor's overdue label.
    const jobLines = read('components/operator/JobView.tsx').split('\n').filter((l) => /-overdue/.test(l));
    expect(jobLines).toHaveLength(1);
    expect(jobLines[0]).toContain("tag.status === 'overdue' && isContractor");
  });
  it('buttons and links are at least 44 px tall', () => {
    for (const cls of [btnPrimary, btnSecondary, chip]) expect(cls).toMatch(/\bh-1[1-2]\b/);
    for (const f of files.filter((x) => x.endsWith('.tsx'))) {
      for (const tag of read(f).match(/<(button|a|Link)\b[^>]*>/g) ?? []) {
        expect(tag, `${f}: ${tag}`).not.toMatch(/\bh-(\d|10)\b(?!\d)/);
      }
    }
  });
});
