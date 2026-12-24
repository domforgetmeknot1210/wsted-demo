'use client';
// R5: my reports, with status words and time to clean; in-app "cleaned" banner.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { MyReport } from '@/lib/data/DataStore';
import type { AppNotification, TagStatus } from '@/lib/data/types';
import { isTest } from '@/lib/rules/spots';
import { BTN_PRIMARY, BigTitle, NavBar, CARD, CleanedBanners, ErrorNote, FOCUS, NAV_SPACE, ReportRow, TopBar } from '@/components/resident/ui';
import { cleanedBanners, errorMessage } from '@/components/resident/helpers';
import { useResident } from '@/components/resident/useResident';
import { liveReload } from '@/lib/ui/liveReload';

/** Logged and not dealt with yet, whether or not an admin has looked. */
const ON_STREET: TagStatus[] = ['reported', 'open', 'overdue', 'assigned', 'on_site'];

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
    return liveReload(store, ['tags', 'notifications'], load);
  }, [store, me, load]);

  async function dismiss(id: string) {
    if (!store) return;
    await store.markNotificationsRead([id]).catch(() => 0);
    await load();
  }

  const banners = reports ? cleanedBanners(notes, reports) : [];

  const onStreet = reports?.filter((r) => !isTest(r.tag) && ON_STREET.includes(r.tag.status)) ?? [];
  const cleaned = reports?.filter((r) => !isTest(r.tag) && r.tag.status === 'cleaned') ?? [];
  const others = reports?.filter((r) => !onStreet.includes(r) && !cleaned.includes(r)) ?? [];

  return (
    <main className={`flex min-h-dvh flex-1 flex-col ${NAV_SPACE}`}>
      <TopBar />
      <div className="flex flex-1 flex-col gap-3.5 px-5 pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <BigTitle>My spots</BigTitle>
          <span className="shrink-0 text-sm text-quiet">Only you see this</span>
        </div>
        <CleanedBanners items={banners} onDismiss={dismiss} />
        {ready && !me && <p className={`${CARD} p-5 text-sm text-quiet`}>Couldn’t find your spots. Go back to the map, then try again.</p>}
        {error && <ErrorNote>{error}</ErrorNote>}
        {reports && reports.length === 0 && (
          <div className={`${CARD} flex flex-col gap-1 p-5`}>
            <p className="text-[17px] font-semibold tracking-tight">Nothing logged yet.</p>
            <p className="mb-4 text-sm text-quiet">When you see waste on the street, it takes a photo and a tap.</p>
            <Link href="/r/report" className={`${BTN_PRIMARY} ${FOCUS}`}>Log waste</Link>
          </div>
        )}
        {reports && reports.length > 0 && (
          <dl className="mt-1 grid grid-cols-2 gap-3">
            <Count n={onStreet.length} label="On the street" dark />
            <Count n={cleaned.length} label="Cleaned" />
          </dl>
        )}
        {reports && reports.length > 0 && (
          <section aria-label="Your spots" className="flex flex-col gap-3.5">
            <Group name="On the street" reports={onStreet} now={now} />
            <Group name="Cleaned" reports={cleaned} now={now} />
            <Group name="Everything else" reports={others} now={now} />
          </section>
        )}
      </div>
      <NavBar current="spots" />
    </main>
  );
}

function Count({ n, label, dark = false }: { n: number; label: string; dark?: boolean }) {
  return (
    <div className={`flex flex-col-reverse rounded-[28px] px-5 pb-4 pt-3.5 ${dark ? 'bg-ink text-card' : 'bg-card shadow-[0_8px_28px_rgba(0,0,0,0.06)]'}`}>
      <dt className={`font-semibold tracking-tight ${dark ? 'text-[#D0D0D4]' : 'text-quiet'}`}>{label}</dt>
      <dd className="text-[clamp(60px,20vw,84px)] font-bold leading-none tracking-[-0.06em]">{n}</dd>
    </div>
  );
}

function Group({ name, reports, now }: { name: string; reports: MyReport[]; now: string }) {
  if (!reports.length) return null;
  return <ul aria-label={name} className={`${CARD} overflow-hidden`}>{reports.map((r) => <ReportRow key={r.tag.id} report={r} now={now} />)}</ul>;
}
