'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '@/components/useStore';
import type { DataStore } from '@/lib/data/DataStore';
import type { ClosedReason, Photo, Profile, Tag, Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { CLOSED_REASON_WORDS, tagStatusWord } from '@/lib/ui/status';
import { DemoLocation } from './DemoLocation';
import { Notice } from './Notice';
import {
  checkOnSite, claimRemainingMs, errorMessage, formatAge, formatCountdown, formatDistance, mapsUrl, tagDetailLine, tooFarMessage,
} from './helpers';
import { useCurrentPoint, useIsApple, useNow } from './hooks';
import { BackHeader, PhotoCapture, PhotoTile } from './JobShell';
import { btnPrimary, btnSecondary, card, chip, focus } from './ui';

const REASONS = (Object.keys(CLOSED_REASON_WORDS) as ClosedReason[]).map((id) => ({ id, label: CLOSED_REASON_WORDS[id] }));

const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

type Loaded = { tag: Tag; photos: Photo[]; me: Profile; zones: Zone[] };

/** C4 to C6 and V2: one job, for contractors and volunteers. */
export function JobView({ id }: { id: string }) {
  const store = useStore();
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const [tag, me, zones] = await Promise.all([store.getTag(id), store.whoami(), store.listZones()]);
      const photos = await store.listPhotos({ tagId: id }).catch(() => [] as Photo[]);
      if (!me) throw new Error('signed out');
      setData({ tag, photos, me, zones }); setFailed(false);
    } catch { setFailed(true); }
  }, [store, id]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('all', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  if (failed) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 p-5">
        <BackHeader title="Job" meta="Not available" />
        <p className={card}>Can&apos;t open this one. It may be gone, or you may be signed in as someone who can&apos;t see it.</p>
        <Link href="/op" className={btnSecondary}>Back to the queue</Link>
      </main>
    );
  }
  if (!store || !data) return <main className="mx-auto w-full max-w-md p-5 text-sm text-quiet">Loading…</main>;
  return <Job store={store} data={data} reload={load} />;
}

function Job({ store, data, reload }: { store: DataStore; data: Loaded; reload: () => Promise<void> }) {
  const { tag, photos, me, zones } = data;
  const gps = useCurrentPoint();
  const apple = useIsApple();
  const nowMs = useNow(1000);
  const [after, setAfter] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [arrivedM, setArrivedM] = useState<number | null>(null);
  const [tooFar, setTooFar] = useState(false); // the check refused once, so offer the way past it
  const [doneNote, setDoneNote] = useState<string | null>(null);
  const [reasonId, setReasonId] = useState<ClosedReason | null>(null);
  const [note, setNote] = useState('');

  const isContractor = me.role === 'contractor';
  const mine = tag.assigneeId === me.id;
  const zone = zones.find((z) => z.id === tag.zoneId)?.name ?? 'Williamsburg';
  const ageMin = (nowMs - Date.parse(tag.createdAt)) / 60_000;
  const before = photos.find((p) => p.kind === 'before');
  const afterSaved = photos.find((p) => p.kind === 'after');
  const remaining = mine && tag.status === 'assigned' ? claimRemainingMs(tag, nowMs) : null;
  const claimExpired = remaining !== null && remaining <= 0;
  const open = tag.status === 'open' || tag.status === 'overdue';
  const active = mine && (tag.status === 'assigned' || tag.status === 'on_site') && !claimExpired;
  const live = gps.point ? checkOnSite(gps.point, tag.point) : null;

  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true); setError(null);
    try { return await fn(); } catch (e) { setError(errorMessage(e)); return undefined; } finally { setBusy(false); }
  }

  /** The 25 m rule from lib/rules; on a fail the measured distance goes on screen. Returns the fix when it passes. */
  async function fixWithinRange() {
    let here;
    try { here = await gps.getFix(); } catch (e) {
      if (!tag.locationDisputed || !gps.point) { setError(errorMessage(e)); return null; }
      here = gps.point; // already flagged: the last known point will do
    }
    const check = checkOnSite(here, tag.point);
    if (!check.ok && !tag.locationDisputed) { setError(tooFarMessage(check.distanceM)); setTooFar(true); return null; }
    return { here, distanceM: check.distanceM };
  }

  const accept = () => run(async () => {
    if (isContractor) await store.assignTag(tag.id, me.id); else await store.claimTag(tag.id);
    await reload();
  });
  const arrive = () => run(async () => {
    const fix = await fixWithinRange(); if (!fix) return;
    await store.arrive(tag.id, fix.here); setArrivedM(fix.distanceM); await reload();
  });
  const arriveAnyway = () => run(async () => {
    const here = await gps.getFix();
    await store.arrive(tag.id, here, { locationWrong: true });
    setTooFar(false); setArrivedM(checkOnSite(here, tag.point).distanceM); await reload();
  });
  const confirm = () => run(async () => {
    if (!after) return;
    const fix = await fixWithinRange(); if (!fix) return;
    await store.confirmClean(tag.id, after, fix.here);
    setDoneNote(`Cleaned at ${time(new Date().toISOString())}, ${tag.locationDisputed ? 'with the location flagged for an admin' : `${fix.distanceM} m from the tag`}. Logged under your name.`);
    await reload();
  });
  const release = () => run(async () => { await store.releaseTag(tag.id); setDoneNote('Released. It is back on the map.'); await reload(); });
  const closeIt = () => run(async () => {
    if (!reasonId) return;
    await store.closeNotCleanable(tag.id, reasonId, note.trim() || undefined);
    setDoneNote('Closed as not cleanable. The resident and admin are told.'); await reload();
  });

  const steps = [
    { label: isContractor ? 'Accepted' : 'Claimed', done: mine && tag.status !== 'open' && tag.status !== 'overdue', detail: time(tag.assignedAt) },
    { label: arrivedM !== null ? `Arrived · ${arrivedM} m from tag` : 'Arrived', done: mine && tag.status === 'on_site', detail: tag.status === 'on_site' ? (tag.locationDisputed ? 'FLAGGED' : 'CHECK OK') : `WITHIN ${RULES.onSiteRadiusM} M` },
    { label: after ? 'After photo ready' : 'After photo', done: false, detail: after ? 'READY' : 'TAKE ONE' },
  ];
  const currentStep = steps.findIndex((s) => !s.done);

  const terminal = tag.status === 'cleaned' || tag.status === 'not_cleanable' || tag.status === 'rejected';

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 p-5">
      <BackHeader title={`${zone} tag`} meta={`${tagDetailLine(tag)} · ${tagStatusWord(tag.status, me.role)} · ${formatAge(ageMin)}`} />

      <div className="grid grid-cols-2 gap-2">
        <PhotoTile blob={before?.blob} caption="Before · resident" empty="No photo on this one" />
        {active
          ? <PhotoCapture blob={after} onChange={setAfter} caption="After" buttonLabel="Take after photo" disabled={busy || tag.status !== 'on_site'} />
          : afterSaved
            ? <PhotoTile blob={afterSaved.blob} caption="After · crew" empty="No after photo" />
            : <div className="flex h-[150px] items-center justify-center rounded-xl border-2 border-dashed border-rule px-3 text-center text-xs text-quiet">{tag.status === 'cleaned' ? 'No after photo on this one.' : 'After photo comes once you are on site.'}</div>}
      </div>
      {active && tag.status === 'assigned' && <p className="-mt-2 text-xs text-quiet">Tap Arrived first. The after photo unlocks within {RULES.onSiteRadiusM} m.</p>}

      {doneNote && <Notice kind="done">{doneNote}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}

      {open && (
        <section className="flex flex-col gap-2.5">
          {tag.status === 'overdue' && isContractor && <span className="label text-overdue!">Overdue · open {formatAge(ageMin)}</span>}
          <button type="button" className={btnPrimary} disabled={busy} onClick={accept}>
            {isContractor ? 'Accept' : `Claim for ${RULES.claimHoldMinutes} min`}
          </button>
          {!isContractor && <p className="text-xs text-quiet">No pressure: if you don&apos;t get to it, it goes back on the map.</p>}
        </section>
      )}

      {!open && !mine && !terminal && <p className={`${card} text-sm`}>Someone else has this one.</p>}
      {terminal && !doneNote && <p className={`${card} text-sm`}>This tag is closed: {tagStatusWord(tag.status, me.role).toLowerCase()}{tag.closedReason ? ` (${CLOSED_REASON_WORDS[tag.closedReason].toLowerCase()})` : ''}.</p>}

      {claimExpired && (
        <section className={`${card} flex flex-col gap-2`}>
          <p className="text-sm font-semibold">Your {RULES.claimHoldMinutes} minutes are up.</p>
          <p className="text-sm text-quiet">No harm done. Let it go back on the map, or claim it again once it is released.</p>
          <button type="button" className={btnSecondary} disabled={busy} onClick={release}>Release it</button>
        </section>
      )}

      {active && (
        <>
          {remaining !== null && (
            <p className="label" aria-live="off">Claim held for <span className="text-ink!">{formatCountdown(remaining)}</span></p>
          )}
          <section aria-label="Steps" className="flex flex-col">
            {steps.map((s, i) => {
              const cur = i === currentStep;
              return (
                <div key={s.label} className="flex items-center gap-3 border-b border-rule py-3" aria-current={cur ? 'step' : undefined}>
                  <span aria-hidden className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs ${s.done ? 'bg-ink text-ground' : cur ? 'border-2 border-ink bg-action text-on-action' : 'border border-rule text-quiet'}`}>{s.done ? '✓' : i + 1}</span>
                  <span className={`flex-1 text-[15px] ${cur ? 'font-semibold' : ''}`}>{s.label}{s.done ? ' (done)' : ''}</span>
                  <span className="label">{s.detail}</span>
                </div>
              );
            })}
          </section>

          {live && <p className="label" role="status">You are {formatDistance(live.distanceM)} from the tag · {live.ok ? 'close enough' : `needs ${RULES.onSiteRadiusM} m or less`}</p>}
          {!gps.point && gps.error && <p className="text-xs text-quiet">{gps.error}</p>}

          <a href={mapsUrl(tag.point, apple)} target="_blank" rel="noopener noreferrer" className={`${btnSecondary} w-full`}>
            Navigate in {apple ? 'Apple Maps' : 'Google Maps'}
          </a>

          {tag.status === 'assigned' ? (
            <>
              <button type="button" className={btnPrimary} disabled={busy} onClick={arrive}>Arrived</button>
              {tooFar && (
                <section aria-label="Location is wrong" className="flex flex-col gap-2">
                  <button type="button" className={`${btnSecondary} w-full`} disabled={busy} onClick={arriveAnyway}>I’m here, my location is wrong</button>
                  <p className="text-xs text-quiet">You can carry on with an after photo. An admin will see that the distance check was skipped.</p>
                </section>
              )}
            </>
          ) : (
            <button type="button" className={btnPrimary} disabled={busy || !after} onClick={confirm}>Confirm cleaned</button>
          )}
          {tag.status === 'on_site' && !after && <p className="-mt-2 text-xs text-quiet">Take the after photo to confirm.</p>}

          {isContractor && (
            <section className="flex flex-col gap-2.5 border-t border-rule pt-4">
              <h2 className="text-[15px] font-semibold">Can&apos;t clean it?</h2>
              <div role="group" aria-label="Reason" className="flex flex-wrap gap-2">
                {REASONS.map((r) => (
                  <button key={r.id} type="button" aria-pressed={reasonId === r.id} onClick={() => setReasonId(r.id)}
                    className={`${chip} ${reasonId === r.id ? 'border-ink! bg-wash font-semibold' : ''}`}>
                    {reasonId === r.id ? '✓ ' : ''}{r.label}
                  </button>
                ))}
              </div>
              {reasonId && (
                <>
                  <label htmlFor="note" className="text-sm">Note <span className="text-quiet">(optional)</span></label>
                  <textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={`rounded-lg border border-rule bg-card p-2.5 text-sm ${focus}`} />
                  <button type="button" className={btnSecondary} disabled={busy} onClick={closeIt}>Close as not cleanable</button>
                </>
              )}
              <p className="text-xs text-quiet">Closes the tag with a reason. The resident and admin are told.</p>
            </section>
          )}

          {tag.status === 'assigned' && (
            <button type="button" className={`${btnSecondary} w-full`} disabled={busy} onClick={release}>
              {isContractor ? 'Release back to the queue' : "Can't get to it? Let it go back on the map"}
            </button>
          )}
        </>
      )}

      <DemoLocation target={tag.point} active={gps.source === 'demo'} label="this tag" />
      <Link href="/op" className={`${btnSecondary} w-full`}>Back to the queue</Link>
    </main>
  );
}
