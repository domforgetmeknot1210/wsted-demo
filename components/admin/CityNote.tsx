'use client';
// A spot's 311 line on the street card: whether it is worth a request, or the request an admin already filed.
import { useEffect, useState } from 'react';
import { FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { CityFacts, Tag } from '@/lib/data/types';
import { CITY_KINDS, cityTime, worthSending } from '@/lib/rules/cityRequest';

const LINK = `min-h-11 text-sm font-semibold underline underline-offset-[3px] disabled:opacity-40 ${FOCUS}`;

/** Undefined while loading, null when it couldn't be read. Mount with a key per spot. */
export function useCityFacts(store: DataStore, tagId: string): CityFacts | null | undefined {
  const [facts, setFacts] = useState<CityFacts | null>();
  useEffect(() => {
    let alive = true;
    store.getCityFacts(tagId).then((f) => { if (alive) setFacts(f); }).catch(() => { if (alive) setFacts(null); });
    return () => { alive = false; };
  }, [store, tagId]);
  return facts;
}

export function CityNote({ store, tag, onDraft, onNumber, onUndo, busy }: {
  store: DataStore; tag: Tag; onDraft: () => void; onNumber: () => void; onUndo: () => void; busy: boolean;
}) {
  const facts = useCityFacts(store, tag.id);
  const sent = tag.cityRequest;
  if (sent) {
    return (
      <div className="mt-3.5 border-t border-rule pt-3">
        <p className="font-semibold tracking-tight">With 311</p>
        <p className="text-sm">{sent.number ? `Number ${sent.number}` : 'No number saved yet'}</p>
        <p className="text-sm text-quiet">{CITY_KINDS[sent.kind].label}. Filed {cityTime(sent.sentAt)}.</p>
        <div className="flex gap-5">
          <button type="button" disabled={busy} onClick={onNumber} className={LINK}>{sent.number ? 'Change 311 number' : 'Add 311 number'}</button>
          <button type="button" disabled={busy} onClick={onUndo} className={LINK}>It wasn’t filed</button>
        </div>
      </div>
    );
  }
  const worth = facts ? worthSending(tag, facts.reportedAt.length) : null;
  return (
    <div className="mt-3.5 border-t border-rule pt-3">
      <p className="font-semibold tracking-tight">{worth?.yes ? 'Worth a 311 request' : '311'}</p>
      <p className="text-sm text-quiet">{worth ? worth.why : facts === null ? 'Couldn’t look up earlier reports here.' : 'Looking up earlier reports here…'}</p>
      <button type="button" disabled={!facts} onClick={onDraft} className={`mt-2.5 h-[50px] w-full rounded-full border border-ink bg-card px-3 font-semibold tracking-tight disabled:opacity-40 ${FOCUS}`}>Draft 311 request</button>
    </div>
  );
}

/** Right after Approve: speaks up only when the spot is worth a request. */
export function ApprovedNote({ store, tag, zone, onDraft }: { store: DataStore; tag: Tag; zone: string; onDraft: () => void }) {
  const facts = useCityFacts(store, tag.id);
  const worth = facts ? worthSending(tag, facts.reportedAt.length) : null;
  if (!worth?.yes) return null;
  return (
    <div className="order-2 flex shrink-0 items-center gap-3 rounded-[22px] bg-ink py-2.5 pl-4 pr-2.5 text-card">
      <p className="min-w-0 flex-1 text-sm"><span className="font-semibold">{zone}, approved.</span> {worth.why}</p>
      <button type="button" onClick={onDraft} className="h-11 shrink-0 rounded-full bg-card px-4 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-card">Draft 311</button>
    </div>
  );
}
