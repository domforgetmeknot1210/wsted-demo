'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DataStore } from '@/lib/data/DataStore';
import type { Point, Profile, PublicTag } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { TagMap } from '@/components/TagMap';
import { DEMO_SPOT } from '@/lib/ui/demo';
import { AlertBanner } from './AlertBanner';
import { DemoLocation } from './DemoLocation';
import { NO_LOCATION_TITLE, errorMessage, formatAge, formatDistance, tagDetailLine } from './helpers';
import { useNearbyAlerts, useNearbyTagAlerts, useNow } from './hooks';
import { Notice } from './Notice';
import { QueueRow } from './QueueRow';
import type { CrewHome } from './useCrewHome';
import { btnPrimary, focus } from './ui';

/** V1 nearby list and map, V2 claim, V3 optional in-app alerts. No dispatches, no overdue alerts. */
export function VolunteerNearby({ store, home, me, hasPoint, demoActive }: { store: DataStore; home: CrewHome; me: Profile; hasPoint: boolean; demoActive: boolean }) {
  const router = useRouter();
  const nowMs = useNow(30_000);
  const [alertsOn, setAlertsOn] = useNearbyAlerts();
  const nearby = useNearbyTagAlerts(home.items, me.id, alertsOn, home.loaded && hasPoint);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [spot, setSpot] = useState<Point>(DEMO_SPOT);
  const radius = me.volunteerRadiusM ?? RULES.defaultVolunteerRadiusM;
  const tags = home.items.filter((i) => i.tag);
  const mine = tags.filter((i) => i.tag!.assigneeId === me.id);
  const open = tags.filter((i) => i.tag!.assigneeId !== me.id);
  const [next, ...rest] = open;
  const mapTags: PublicTag[] = tags.map(({ tag: t }) => ({ id: t!.id, point: t!.point, status: t!.status === 'overdue' ? 'open' : t!.status, createdAt: t!.createdAt }));
  const nowIso = new Date(nowMs).toISOString();

  // Without a location the queue is empty by design (V1). For the demo button, aim at an open tag from the public map.
  useEffect(() => {
    let alive = true;
    store.listPublicMap().then(({ tags: pub }) => {
      const t = pub.find((x) => x.status === 'open' || x.status === 'overdue');
      if (alive && t) setSpot(t.point);
    }).catch(() => { /* the fallback spot stays */ });
    return () => { alive = false; };
  }, [store]);

  async function claim(id: string) {
    setBusy(true); setError(null);
    try { await store.claimTag(id); router.push(`/op/job/${id}`); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col">
          <h2 className="text-lg font-semibold">Nearby</h2>
          <span className="label">{hasPoint ? `Within ${radius} m` : 'Needs your location'}</span>
        </div>
        <label className="flex min-h-11 items-center gap-2 rounded-full border border-rule bg-card px-3 text-xs">
          <input type="checkbox" className={`h-5 w-5 accent-blue ${focus}`} checked={alertsOn} onChange={(e) => setAlertsOn(e.target.checked)} />
          <span className="label">Nearby alerts {alertsOn ? 'on' : 'off'}</span>
        </label>
      </div>
      {alertsOn && (
        <p className="-mt-2 text-xs text-quiet">
          {hasPoint
            ? 'A banner appears here when a new tag opens near you while this screen is open. No push notifications needed.'
            : 'Alerts start once your location is on.'}
        </p>
      )}
      <AlertBanner alerts={nearby.alerts} nowMs={nowMs} onRead={nearby.dismiss} readLabel="Dismiss" />

      {!hasPoint ? (
        <section className="flex flex-col gap-1.5 rounded-xl border border-rule bg-card p-4">
          <p className="text-sm font-semibold">{NO_LOCATION_TITLE}</p>
          <p className="text-xs text-quiet">We look for open tags within {radius} m of you. Your location is not shared with the neighborhood.</p>
        </section>
      ) : (
        <div className="relative h-[300px] overflow-hidden rounded-xl border border-rule">
          <TagMap tags={mapTags} dropoffs={[]} now={nowIso} className="absolute inset-0" />
        </div>
      )}
      {error && <Notice kind="error">{error}</Notice>}

      {mine.length > 0 && (
        <section aria-label="Your claim" className="flex flex-col">
          <span className="label">Yours right now</span>
          {mine.map((i) => <QueueRow key={i.tag!.id} item={i} role={me.role} zones={home.zones} />)}
        </section>
      )}

      {next?.tag ? (
        <section className="flex flex-col gap-2.5 rounded-xl border border-rule bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-base font-semibold">{home.zones.find((z) => z.id === next.tag!.zoneId)?.name ?? 'Williamsburg'}</span>
              <span className="label">{tagDetailLine(next.tag)} · {formatAge(next.ageMinutes)}</span>
            </div>
            <span className="whitespace-nowrap text-sm text-quiet">{formatDistance(next.distanceM) ?? ''}</span>
          </div>
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => claim(next.tag!.id)}>Claim for {RULES.claimHoldMinutes} min</button>
          <p className="text-xs text-quiet">No pressure: if you don&apos;t get to it, it goes back on the map.</p>
        </section>
      ) : mine.length === 0 && hasPoint ? (
        <p className="rounded-xl border border-rule bg-card p-4 text-sm text-quiet">Nothing open within {radius} m. Enjoy the quiet.</p>
      ) : null}

      {rest.length > 0 && (
        <section aria-label="More nearby" className="flex flex-col">
          {rest.map((i) => <QueueRow key={i.tag!.id} item={i} role={me.role} zones={home.zones} />)}
        </section>
      )}

      <p className="rounded-[10px] bg-wash px-3.5 py-3 text-[13px] leading-snug">Gloves and bags on. Skip anything that looks hazardous or sits on private property.</p>
      <DemoLocation target={(next ?? mine[0])?.tag?.point ?? spot} active={demoActive} label="the nearest tag" />
    </>
  );
}
