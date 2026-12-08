'use client';
import { useState } from 'react';
import type { DataStore } from '@/lib/data/DataStore';
import type { Profile } from '@/lib/data/types';
import { AlertBanner } from './AlertBanner';
import { DemoLocation } from './DemoLocation';
import { visibleAlerts } from './helpers';
import { useNow } from './hooks';
import { QueueRow } from './QueueRow';
import type { CrewHome } from './useCrewHome';
import { focus } from './ui';

/** C1 shift toggle, C3 alerts, C2 queue. */
export function ContractorQueue({ store, home, me, demoActive }: { store: DataStore; home: CrewHome; me: Profile; demoActive: boolean }) {
  const nowMs = useNow(30_000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alerts = visibleAlerts(me.role, home.notifications);
  const onShift = !!me.onShift;
  const firstWithPoint = home.items.find((i) => (i.tag ?? i.dropoff)?.point);

  async function toggleShift(on: boolean) {
    setBusy(true); setError(null);
    try { home.setMe(await store.setShift(on)); } catch { setError("Couldn't change your shift. Try again."); }
    setBusy(false);
  }
  async function markRead(id: string) {
    try { await store.markNotificationsRead([id]); } catch { setError("Couldn't mark that read. Try again."); }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-rule bg-card p-3">
        <div className="flex flex-col">
          <label htmlFor="shift" className="text-sm font-semibold">{onShift ? 'On shift' : 'Off shift'}</label>
          <span className="text-xs text-quiet">{onShift ? 'You get dispatches and alerts.' : 'No dispatches or alerts until you start a shift.'}</span>
        </div>
        <button
          id="shift" type="button" role="switch" aria-checked={onShift} disabled={busy}
          onClick={() => toggleShift(!onShift)}
          className={`relative h-11 w-[68px] shrink-0 rounded-full border border-ink transition-colors disabled:opacity-40 ${onShift ? 'bg-blue' : 'bg-card'} ${focus}`}
        >
          <span className="sr-only">{onShift ? 'End shift' : 'Start shift'}</span>
          <span aria-hidden className={`absolute top-1 h-8 w-8 rounded-full border border-ink bg-card transition-all ${onShift ? 'left-[30px]' : 'left-1'}`} />
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-overdue">{error}</p>}

      <AlertBanner alerts={alerts} nowMs={nowMs} onRead={markRead} />

      <section className="flex flex-col">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">Your queue</h2>
          <span className="label">Assigned first, then age, then distance</span>
        </div>
        {home.items.length === 0 ? (
          <p className="mt-3 rounded-xl border border-rule bg-card p-4 text-sm text-quiet">Nothing waiting. The zone is clear.</p>
        ) : (
          <div className="mt-1.5 flex flex-col">
            {home.items.map((i) => <QueueRow key={i.tag?.id ?? i.dropoff?.id} item={i} role={me.role} zones={home.zones} />)}
          </div>
        )}
      </section>
      <DemoLocation target={(firstWithPoint?.tag ?? firstWithPoint?.dropoff)?.point} active={demoActive} label="the first job in the queue" />
    </>
  );
}
