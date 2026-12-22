'use client';
// Shared admin header: wordmark, nav, Reset demo, role switcher. Gates the page on an admin session.
// Reset demo shows only once the server says this phone has entered the team passcode (always in the browser build).
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PasscodeDialog } from '@/components/PasscodeDialog';
import { RoleSwitcher } from '@/components/RoleSwitcher';
import { LoadFailed } from './LoadFailed';
import { useStore } from '@/components/useStore';
import type { TeamAccess } from '@/lib/data/DataStore';
import { DataError } from '@/lib/data/errors';
import type { Profile } from '@/lib/data/types';
import { DEMO_ACCOUNTS } from '@/lib/seed/accounts';

const NAV = [
  { href: '/admin', label: 'Live' },
  { href: '/admin/log', label: 'Live log' },
  { href: '/admin/heatmaps', label: 'Heat maps' },
  { href: '/admin/dropoffs', label: 'Drop-offs' },
  { href: '/admin/moderation', label: 'Moderation' },
  { href: '/admin/settings', label: 'Settings' },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const store = useStore();
  const pathname = usePathname();
  const [me, setMe] = useState<Profile | null>(null);
  const [checked, setChecked] = useState(false);
  const [access, setAccess] = useState<TeamAccess>('locked');
  const [asking, setAsking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [offline, setOffline] = useState(false); // the server did not answer, which is not the same as "not signed in"
  const [busy, setBusy] = useState(false);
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

  async function reset() {
    if (!store) return;
    setConfirming(false);
    setBusy(true);
    setNote(null);
    try {
      await store.signInAs(DEMO_ACCOUNTS.admin).catch(() => {}); // demo: the presenter resets as admin
      await store.resetDemo();
      await store.signInAs(DEMO_ACCOUNTS.admin);
      await store.runOverdueScan();
      await refresh();
    } catch {
      setNote('Reset did not finish. Try again.');
    }
    setBusy(false);
  }

  async function viewAsAdmin() {
    if (!store) return;
    try { await store.signInAs(DEMO_ACCOUNTS.admin); setNote(null); await refresh(); } catch (e) {
      if (e instanceof DataError && e.code === 'passcode_required') setAsking(true);
      else setNote('No demo accounts yet. Press Reset demo first.');
    }
  }

  const isAdmin = me?.role === 'admin';

  return (
    <div className="flex min-h-screen flex-col">
      <header className="on-brand flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-ink bg-brand px-4 py-3 text-on-brand md:px-8">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="flex items-center gap-3">
            <span role="img" aria-label="WSTED" className="wsted-mark h-9 w-[37px]" />
            <span className="font-mono text-base font-bold tracking-[0.08em]">WSTED OPS</span>
          </span>
          <nav aria-label="Admin" className="flex flex-wrap gap-1 text-sm">
            {NAV.map((n) => {
              const active = n.href === '/admin' ? pathname === '/admin' : pathname.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-11 items-center rounded-lg px-3 ${active ? 'bg-ink font-semibold text-ground' : 'text-ink hover:bg-ink/10'}`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {access !== 'locked' && (
            <button onClick={() => setConfirming(true)} disabled={!store || busy} className="h-11 rounded-lg border border-ink bg-card px-4 text-sm font-semibold text-ink disabled:opacity-40">
              {busy ? 'Resetting…' : 'Reset demo'}
            </button>
          )}
          <RoleSwitcher />
        </div>
      </header>

      {asking && store && <PasscodeDialog store={store} onClose={() => setAsking(false)} onUnlocked={() => { setAsking(false); viewAsAdmin(); }} />}
      {confirming && (
        <ConfirmDialog title="Reset the demo?" confirmLabel="Reset demo" onConfirm={reset} onClose={() => setConfirming(false)}>
          {access === 'open'
            ? 'This replaces everything in this browser with new sample data, including reports made here.'
            : 'This replaces the sample data for everyone using the demo right now. Reports from real phones stay.'}
        </ConfirmDialog>
      )}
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
            <p className="text-lg font-semibold">Admin screens need an admin account.</p>
            <p className="text-quiet">{me ? `This tab is signed in as ${me.displayName} (${me.role}).` : 'This tab is not signed in.'} Choose Admin in the role switcher, or use the button.</p>
            <button onClick={viewAsAdmin} disabled={!store} className="h-11 w-fit rounded-lg border-2 border-action-edge bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-40">View as admin</button>
          </div>
        </main>
      )}
    </div>
  );
}
