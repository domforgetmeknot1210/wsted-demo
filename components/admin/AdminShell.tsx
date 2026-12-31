'use client';
// Around every admin page: the mark, More and the way back to the map on top, and the bar with the four main pages.
// Gates the page on an admin session.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { PasscodeDialog } from '@/components/PasscodeDialog';
import { DemoLocation } from '@/components/resident/DemoLocation';
import { Bar, BTN_PRIMARY, CARD, FEEDBACK_ICON, FOCUS, PILL, PIN_ICON, type BarItem } from '@/components/resident/ui';
import { LoadFailed } from './LoadFailed';
import { TestSpotsSwitch } from './TestSpotsSwitch';
import { useStore } from '@/components/useStore';
import type { TeamAccess } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';
import type { Profile } from '@/lib/data/types';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { DEMO_SPOT, readDemoLocation, writeDemoLocation } from '@/lib/ui/demo';
import { PHOTO_CHECK_SAMPLES, SHOW_BUILDINGS, SHOW_CREW } from '@/lib/ui/features';

const NAV: BarItem[] = [
  { id: '/admin', href: '/admin', label: 'Spots', icon: PIN_ICON },
  { id: '/admin/feedback', href: '/admin/feedback', label: 'Feedback', icon: () => FEEDBACK_ICON },
  { id: '/admin/log', href: '/admin/log', label: 'Live log', icon: (on) => <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" className={on ? 'fill-none stroke-card' : ''} /></> },
  { id: '/admin/heatmaps', href: '/admin/heatmaps', label: 'Heat maps', icon: () => <path d="M12.5 3c.5 3.6 5.5 5.4 5.5 10.8A6 6 0 0 1 12 20a6 6 0 0 1-6-6.2c0-2.3 1.2-3.9 2.3-5 .3 1.6 1 2.4 1.9 2.9C9.8 8.2 10.8 5 12.5 3z" /> },
];
const MORE = [
  ...(SHOW_BUILDINGS ? [{ href: '/admin/report', label: 'Building report' }] : []),
  ...(PHOTO_CHECK_SAMPLES ? [{ href: '/admin/chalk', label: 'Crew photos' }] : []),
  { href: '/admin/training', label: 'Training photos' },
  { href: '/admin/settings', label: 'Settings' },
  ...(SHOW_CREW ? [
    { href: '/admin/crew', label: 'Crew dispatch' },
    { href: '/admin/moderation', label: 'First reports' },
    { href: '/admin/dropoffs', label: 'Drop-offs' },
  ] : []),
];
const MORE_ITEM = `flex min-h-[52px] w-full items-center border-t border-rule px-3 text-left text-[17px] font-semibold tracking-tight ${FOCUS}`;

export function AdminShell({ children }: { children: React.ReactNode }) {
  const store = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const [more, setMore] = useState(false);
  const [demoSpot, setDemoSpot] = useState(false);
  const [me, setMe] = useState<Profile | null>(null);
  const [checked, setChecked] = useState(false);
  const [access, setAccess] = useState<TeamAccess>('locked');
  const [asking, setAsking] = useState(false);
  const [offline, setOffline] = useState(false); // the server did not answer, which is not the same as "not signed in"
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!store) return;
    try {
      const [who, team] = await Promise.all([store.whoami(), store.teamAccess()]);
      setMe(who);
      setAccess(team);
      setOffline(false);
    } catch { setOffline(true); }
    setChecked(true);
  }, [store]);

  // The role switcher changes the session without a navigation; the store tells this tab when it does.
  useEffect(() => {
    if (!store) return;
    const first = setTimeout(refresh, 0);
    const off = store.subscribe('session', () => { refresh(); });
    return () => { clearTimeout(first); off(); };
  }, [store, refresh]);

  const isAdmin = me?.role === 'admin';

  async function viewAsAdmin() {
    if (!store) return;
    try { await store.signInAs(DEMO_ACCOUNTS.admin); setNote(null); await refresh(); } catch (e) {
      if (e instanceof DataError && e.code === 'passcode_required') setAsking(true);
      else setNote('Couldn’t open admin. Check your signal, then try again.');
    }
  }

  // New comments, counted for the bar. No count while the list can't be read.
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!store || !isAdmin) return;
    const read = () => { store.listFeedback().then((rows) => setUnread(rows.filter((f) => !f.doneAt).length)).catch(() => setUnread(0)); };
    const first = setTimeout(read, 0);
    const off = store.subscribe('feedback', read);
    return () => { clearTimeout(first); off(); };
  }, [store, isAdmin]);

  /** The map is the resident side, so this phone acts as its own resident there. The passcode is kept unless they lock. */
  async function toMap(lock = false) {
    setMore(false);
    if (!store) return;
    try {
      if (lock) await store.lockTeam();
      await store.signInAs(DEMO_ACCOUNTS.resident);
    } catch { if (lock) { setNote('Couldn’t lock this phone. Check your signal, then try again.'); return; } }
    router.push('/r');
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="print:hidden relative z-30 mx-auto flex w-full max-w-md items-start justify-between px-5 pt-[max(0.875rem,env(safe-area-inset-top))] lg:mx-0 lg:max-w-none lg:px-6 lg:pt-6">
        <Link href="/admin" aria-label="Admin, spots" className={`rounded-lg text-ink lg:ml-5 lg:mt-5 ${FOCUS}`}><span aria-hidden="true" className="wsted-mark block h-[46px] w-[48px]" /></Link>
        <div className="flex gap-2.5">
          <button type="button" aria-expanded={more} aria-controls="admin-more" onClick={() => { setMore(!more); setDemoSpot(!!readDemoLocation()); }} className={`${PILL} ${FOCUS}`}>More</button>
          <button type="button" onClick={() => toMap()} disabled={!store} className={`${PILL} ${FOCUS} disabled:opacity-40`}>Map</button>
        </div>
        {more && (
          <div id="admin-more" className="absolute right-5 top-full mt-2.5 flex max-h-[calc(100dvh-6rem)] w-[min(24rem,calc(100vw-2.5rem))] flex-col overflow-y-auto rounded-[28px] bg-card p-2 shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_18px_50px_rgba(0,0,0,0.22)] lg:right-6">
            {store && isAdmin && <TestSpotsSwitch store={store} />}
            <nav aria-label="More">
              {MORE.map((n) => <Link key={n.href} href={n.href} onClick={() => setMore(false)} aria-current={pathname.startsWith(n.href) ? 'page' : undefined} className={MORE_ITEM}>{n.label}</Link>)}
            </nav>
            {access === 'unlocked' && <button type="button" onClick={() => toMap(true)} className={MORE_ITEM}>Lock this phone</button>}
            <DemoLocation target={DEMO_SPOT} active={demoSpot} onUse={(p) => { writeDemoLocation(p); setDemoSpot(true); }} onClear={() => { writeDemoLocation(null); setDemoSpot(false); }} />
          </div>
        )}
      </header>
      {isAdmin && (
        <div className="print:hidden pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-md px-5 pb-[max(1.125rem,env(safe-area-inset-bottom))] lg:absolute lg:inset-x-auto lg:bottom-auto lg:right-[13rem] lg:top-3 lg:w-[23rem] lg:p-0">
          <Bar label="Admin" className="pointer-events-auto" current={pathname} items={NAV.map((n) => (n.id === '/admin/feedback' ? { ...n, badge: unread } : n))} />
        </div>
      )}

      {asking && store && <PasscodeDialog store={store} onClose={() => setAsking(false)} onUnlocked={() => { setAsking(false); viewAsAdmin(); }} />}
      {note && <p role="alert" className="mx-auto w-full max-w-md px-5 pt-4 text-sm">{note}</p>}

      {!checked ? (
        <p className="mx-auto w-full max-w-md px-5 py-8 text-quiet">Loading…</p>
      ) : offline && !me ? (
        <main className="mx-auto w-full max-w-md px-5 py-8"><LoadFailed onRetry={refresh} /></main>
      ) : isAdmin ? (
        children
      ) : (
        <main className="mx-auto w-full max-w-md px-5 py-8">
          <div className={`${CARD} flex flex-col gap-3 p-6`}>
            <p className="text-2xl font-bold leading-tight tracking-[-0.04em]">This side is for WSTED admins.</p>
            <p className="text-quiet">Enter the passcode to open it, or go back to the map.</p>
            <button onClick={viewAsAdmin} disabled={!store} className={`${BTN_PRIMARY} ${FOCUS} mt-2`}>Open admin</button>
          </div>
        </main>
      )}
    </div>
  );
}
