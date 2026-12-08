'use client';
// R5: my reports, with status words and time to clean; in-app "cleaned" banner.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { MyReport } from '@/lib/data/DataStore';
import type { AppNotification } from '@/lib/data/types';
import { RoleSwitcher } from '@/components/RoleSwitcher';
import { CleanedBanners, ErrorNote, PageHeader, ReportRow, BTN_PRIMARY, FOCUS } from '@/components/resident/ui';
import { cleanedBanners, errorMessage } from '@/components/resident/helpers';
import { useResident } from '@/components/resident/useResident';

export default function MyReportsPage() {
  const { store, me, ready } = useResident();
  const [reports, setReports] = useState<MyReport[] | null>(null);
  const [notes, setNotes] = useState<AppNotification[]>([]);
  const [now, setNow] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!store || !me) return;
    try {
      const [r, n] = await Promise.all([store.listMyReports(), store.listNotifications()]);
      setNow(new Date().toISOString()); setReports(r); setNotes(n); setError(null);
    } catch (e) { setError(errorMessage(e)); }
  }, [store, me]);

  useEffect(() => {
    if (!store || !me) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('all', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, me, load]);

  async function dismiss(id: string) {
    if (!store) return;
    await store.markNotificationsRead([id]).catch(() => 0);
    await load();
  }

  const banners = reports ? cleanedBanners(notes, reports) : [];

  return (
    <main className="flex flex-1 flex-col pb-6">
      <PageHeader title="My reports" sub="Only you see this list" aside={<RoleSwitcher />} />
      <div className="mx-5 flex flex-col gap-3">
        <CleanedBanners items={banners} onDismiss={dismiss} />
        {ready && !me && <p className="rounded-xl border border-rule bg-card p-4 text-sm text-quiet">No account on this tab yet. Use the demo menu on the map screen to pick Resident.</p>}
        {error && <ErrorNote>{error}</ErrorNote>}
        {reports && reports.length === 0 && (
          <div className="flex flex-col gap-3 rounded-xl border border-rule bg-card p-5">
            <p className="text-[15px] font-semibold">Nothing reported yet.</p>
            <p className="text-sm text-quiet">When you spot something, it takes a photo and a tap.</p>
            <Link href="/r/report" className={`${BTN_PRIMARY} ${FOCUS}`}>Report waste</Link>
          </div>
        )}
        {reports && reports.length > 0 && (
          <ul className="flex flex-col gap-2.5" aria-label="Your reports">
            {reports.map((r) => <ReportRow key={r.tag.id} report={r} now={now} />)}
          </ul>
        )}
      </div>
    </main>
  );
}
