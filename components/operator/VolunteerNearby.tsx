'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { DataStore } from '@/lib/data/DataStore';
import type { Profile, PublicTag } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { TagMap } from '@/components/TagMap';
import { DemoLocation } from './DemoLocation';
import { errorMessage, formatAge, formatDistance, tagDetailLine } from './helpers';
import { useNearbyAlerts } from './hooks';
import { QueueRow } from './QueueRow';
import type { CrewHome } from './useCrewHome';
import { btnPrimary, focus } from './ui';

/** V1 nearby list and map, V3 optional alerts. No dispatches, no overdue alerts. */
export function VolunteerNearby({ store, home, me, hasPoint, demoActive }: { store: DataStore; home: CrewHome; me: Profile; hasPoint: boolean; demoActive: boolean }) {
  const router = useRouter();
  const [alertsOn, setAlertsOn] = useNearbyAlerts();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const radius = me.volunteerRadiusM ?? RULES.defaultVolunteerRadiusM;
  const tags = home.items.filter((i) => i.tag);
  const mine = tags.filter((i) => i.tag!.assigneeId === me.id);
  const open = tags.filter((i) => i.tag!.assigneeId !== me.id);
  const [next, ...rest] = open;
  const mapTags: PublicTag[] = tags.map(({ tag: t }) => ({ id: t!.id, point: t!.point, status: t!.status === 'overdue' ? 'open' : t!.status, createdAt: t!.createdAt }));
  const nowIso = new Date().toISOString();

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
      {alertsOn && <p className="-mt-2 text-xs text-quiet">Saved on this device. Alerts start working when push notifications arrive; nothing is sent yet.</p>}

      {!hasPoint && <p className="rounded-xl border border-rule bg-card p-4 text-sm text-quiet">Allow location access to see tags within {radius} m. Nothing is shared with the neighborhood.</p>}

      <div className="relative h-[300px] overflow-hidden rounded-xl border border-rule">
        <TagMap tags={mapTags} dropoffs={[]} now={nowIso} className="absolute inset-0" />
      </div>
      {error && <p role="alert" className="text-sm text-overdue">{error}</p>}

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
      <DemoLocation target={(next ?? mine[0])?.tag?.point} active={demoActive} label="the nearest tag" />
    </>
  );
}
