'use client';
// Shared admin header: the mark, More (everything beyond the two lists) and the way back to the map. Gates the page on an
// admin session.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { PasscodeDialog } from '@/components/PasscodeDialog';
import { DemoLocation } from '@/components/resident/DemoLocation';
import { LoadFailed } from './LoadFailed';
import { TestSpotsSwitch } from './TestSpotsSwitch';
import { useStore } from '@/components/useStore';
import type { TeamAccess } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';
import type { Profile } from '@/lib/data/types';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';
import { DEMO_SPOT, readDemoLocation, writeDemoLocation } from '@/lib/ui/demo';
import { SHOW_CREW } from '@/lib/ui/features';

const NAV = [
  { href: '/admin', label: 'Spots' },
  { href: '/admin/feedback', label: 'Feedback' },
  { href: '/admin/log', label: 'Live log' },
  { href: '/admin/heatmaps', label: 'Heat maps' },
  { href: '/admin/settings', label: 'Settings' },
  ...(SHOW_CREW ? [
    { href: '/admin/crew', label: 'Crew dispatch' },
    { href: '/admin/moderation', label: 'First reports' },
    { href: '/admin/dropoffs', label: 'Drop-offs' },
  ] : []),
];
const MORE_ITEM = 'flex min-h-11 w-full items-center rounded-lg px-3 text-left font-semibold';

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

  // New comments, counted for the More button. No count while the list can't be read.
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
      <header className="on-brand relative bg-brand px-4 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] text-on-brand">
        <div className="mx-auto flex max-w-md items-center gap-3">
          <Link href="/admin" aria-label="Admin, spots" className="flex min-h-11 items-center gap-3">
            <span aria-hidden="true" className="wsted-mark h-[46px] w-[48px]" />
            <span className="text-xl font-bold">Admin</span>
          </Link>
          <button type="button" aria-expanded={more} aria-controls="admin-more" onClick={() => { setMore(!more); setDemoSpot(!!readDemoLocation()); }} className="ml-auto h-11 px-3 font-semibold underline underline-offset-4">More{unread > 0 && <span className="ml-2 inline-flex min-w-6 justify-center rounded-full bg-ink px-1.5 text-sm text-ground no-underline"><span className="sr-only">, new feedback: </span>{unread}</span>}</button>
          <button type="button" onClick={() => toMap()} disabled={!store} className="h-11 rounded-[10px] border border-ink bg-card px-5 font-semibold text-ink disabled:opacity-40">Map</button>
        </div>
        {more && (
          <div id="admin-more" className="absolute inset-x-0 top-full z-30 max-h-[calc(100dvh-5rem)] overflow-y-auto border-y border-ink bg-card px-4 py-3 text-ink">
            <div className="mx-auto flex max-w-md flex-col">
              {store && isAdmin && <TestSpotsSwitch store={store} />}
              <nav aria-label="Admin" className="flex flex-col">
                {NAV.map((n) => {
                  const active = n.href === '/admin' ? pathname === '/admin' : pathname.startsWith(n.href);
                  return <Link key={n.href} href={n.href} onClick={() => setMore(false)} aria-current={active ? 'page' : undefined} className={`${MORE_ITEM} ${active ? 'bg-brand' : ''}`}>{n.label}{n.href === '/admin/feedback' && unread > 0 ? `, ${unread} new` : ''}</Link>;
                })}
              </nav>
              {access === 'unlocked' && <button type="button" onClick={() => toMap(true)} className={MORE_ITEM}>Lock this phone</button>}
              <div className="mt-2">
                <DemoLocation target={DEMO_SPOT} active={demoSpot} onUse={(p) => { writeDemoLocation(p); setDemoSpot(true); }} onClear={() => { writeDemoLocation(null); setDemoSpot(false); }} />
              </div>
            </div>
          </div>
        )}
      </header>

      {asking && store && <PasscodeDialog store={store} onClose={() => setAsking(false)} onUnlocked={() => { setAsking(false); viewAsAdmin(); }} />}
      {note && <p role="alert" className="border-b border-rule bg-card px-4 py-2 text-sm md:px-8">{note}</p>}

      {!checked ? (
        <p className="label px-4 py-8 md:px-8">Loading…</p>
      ) : offline && !me ? (
        <main className="mx-auto w-full max-w-[1440px] px-4 py-8 md:px-8"><LoadFailed onRetry={refresh} /></main>
      ) : isAdmin ? (
        children
      ) : (
        <main className="mx-auto w-full max-w-[1440px] px-4 py-8 md:px-8">
          <div className="flex max-w-xl flex-col gap-3 rounded-xl border border-rule bg-card p-6">
            <p className="text-lg font-semibold">This side is for WSTED admins.</p>
            <p className="text-quiet">Enter the passcode to open it, or go back to the map.</p>
            <button onClick={viewAsAdmin} disabled={!store} className="h-11 w-fit rounded-lg border-2 border-action-edge bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-40">Open admin</button>
          </div>
        </main>
      )}
    </div>
  );
}
