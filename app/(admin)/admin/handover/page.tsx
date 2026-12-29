'use client';
// More > Handover: pass a building to another cleaning company. Permission first, then a private link to its job sheet.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { HandoverCard } from '@/components/handover/HandoverCard';
import { HandoverForm } from '@/components/handover/HandoverForm';
import { LoadFailed } from '@/components/admin/LoadFailed';
import { BigTitle, BTN_PRIMARY, BTN_SECONDARY, CARD, FOCUS, NAV_SPACE } from '@/components/resident/ui';
import { useStore } from '@/components/useStore';
import type { Building, HandoverRow } from '@/lib/data/types';

export default function HandoverPage() {
  const store = useStore();
  const [data, setData] = useState<{ buildings: Building[]; list: HandoverRow[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => {
    if (!store) return;
    try {
      const [buildings, list] = await Promise.all([store.listBuildings(), store.listHandovers()]);
      setData({ buildings, list }); setFailed(false);
    } catch { setFailed(true); }
  }, [store]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  if (failed && !data) return <main className="mx-auto w-full max-w-md px-5 py-6"><LoadFailed onRetry={load} /></main>;
  return (
    <main className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-5 pt-4 lg:max-w-3xl ${NAV_SPACE} lg:pb-10 print:max-w-none print:p-0`}>
      <div className="flex flex-col gap-3 print:hidden">
        <BigTitle second="To another company">Handover</BigTitle>
        <p className="text-sm text-quiet">For a building that wants cleaning but that WSTED can’t serve. Nothing is shared until someone at the building agrees.</p>
      </div>
      {!data && <p role="status" className="py-6 text-quiet">Loading…</p>}
      {data?.buildings.length === 0 && (
        <div className={`${CARD} flex flex-col gap-3 p-5`}>
          <p className="text-[17px] font-semibold tracking-tight">No buildings yet.</p>
          <p className="text-sm text-quiet">Add one, then label its spots in Spots.</p>
          <Link href="/admin/settings#buildings" className={`${BTN_PRIMARY} ${FOCUS}`}>Add a building</Link>
        </div>
      )}
      {store && !!data?.buildings.length && (adding
        ? <section aria-label="New handover" className={`${CARD} p-[18px] print:hidden`}><HandoverForm store={store} buildings={data.buildings} onSaved={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} /></section>
        : <button type="button" onClick={() => setAdding(true)} className={`${data.list.length ? BTN_SECONDARY : BTN_PRIMARY} ${FOCUS} print:hidden`}>New handover</button>)}
      {store && data?.list.map((h) => <HandoverCard key={h.id} store={store} handover={h} buildings={data.buildings} onChange={load} />)}
    </main>
  );
}
