'use client';
// R8: account, volunteer toggle with a code of conduct to accept.
import { useState } from 'react';
import Link from 'next/link';
import { PasscodeDialog } from '@/components/PasscodeDialog';
import { RoleSwitcher } from '@/components/RoleSwitcher';
import { ConductCard, ErrorNote, FOCUS, PageHeader } from '@/components/resident/ui';
import { errorMessage } from '@/components/resident/helpers';
import { DataError } from '@/lib/data/errors';
import { useResident } from '@/components/resident/useResident';

export default function ProfilePage() {
  const { store, me, ready, refresh } = useResident();
  const [reading, setReading] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const isVolunteer = me?.role === 'volunteer';

  async function set(on: boolean, ok?: boolean) {
    if (!store) return;
    setBusy(true); setError(null);
    try { await store.setVolunteer(on, ok); setReading(false); setAccepted(false); await refresh(); }
    catch (e) {
      if (e instanceof DataError && e.code === 'passcode_required') setAsking(true);
      else setError(e instanceof DataError && e.code === 'forbidden' ? 'To volunteer, accept the code of conduct first.' : errorMessage(e));
    } finally { setBusy(false); }
  }

  function toggle() {
    if (isVolunteer) { set(false); return; }
    // Already accepted before? The store lets that through. Otherwise show the code first.
    if (me?.volunteerAcceptedAt) { set(true); return; }
    setReading((r) => !r);
  }

  return (
    <main className="flex flex-1 flex-col pb-6">
      <PageHeader title="Profile" aside={<RoleSwitcher />} />
      <div className="mx-5 flex flex-col gap-4">
        {ready && !me && <p className="rounded-xl border border-rule bg-card p-4 text-sm text-quiet">No account on this tab yet. Use the demo menu on the map screen to pick Resident.</p>}
        {me && (
          <>
            <section aria-label="Account" className="flex flex-col gap-3 rounded-xl border border-rule bg-card p-4">
              <div className="flex flex-col gap-0.5">
                <span className="text-lg font-semibold">{me.displayName}</span>
                <span className="label">{isVolunteer ? 'Resident · volunteer' : 'Resident'}</span>
              </div>
              <div className="flex flex-col gap-0.5 border-t border-rule pt-3">
                <span className="label">Reports sent</span>
                <span className="font-mono text-2xl font-bold tabular-nums">{me.reportCount}</span>
              </div>
            </section>

            <section aria-labelledby="vol-title" className="flex flex-col gap-3 rounded-xl border border-rule bg-card p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-0.5">
                  <h2 id="vol-title" className="text-[15px] font-semibold">Neighbor volunteer</h2>
                  <span className="text-sm text-quiet">{isVolunteer ? 'On' : 'Off'}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isVolunteer}
                  aria-labelledby="vol-title"
                  disabled={busy}
                  onClick={toggle}
                  className={`flex h-11 w-[72px] shrink-0 items-center rounded-full border border-ink px-1 disabled:opacity-40 ${FOCUS} ${isVolunteer ? 'justify-end bg-ink' : 'justify-start bg-card'}`}
                >
                  <span className="sr-only">{isVolunteer ? 'On' : 'Off'}</span>
                  <span aria-hidden="true" className={`flex size-8 items-center justify-center rounded-full font-mono text-[10px] ${isVolunteer ? 'bg-ground text-ink' : 'bg-ink text-ground'}`}>{isVolunteer ? 'ON' : 'OFF'}</span>
                </button>
              </div>
              <p className="text-sm leading-snug text-quiet">
                Volunteers pick up open spots near them. You do that in the crew view at{' '}
                <Link href="/op" className={`inline-flex min-h-11 items-center font-mono text-ink underline ${FOCUS}`}>/op</Link>, not here. Turn it off any time.
              </p>
              {isVolunteer && (
                <Link href="/op" className={`flex h-12 items-center justify-center rounded-[10px] border border-ink text-[15px] font-semibold ${FOCUS}`}>Open the crew view</Link>
              )}
            </section>

            {reading && !isVolunteer && <ConductCard accepted={accepted} onToggleAccept={setAccepted} onConfirm={() => set(true, true)} busy={busy} />}
            {error && <ErrorNote>{error}</ErrorNote>}
            {/* Only turning volunteering on asks for the passcode, after the code of conduct is accepted. */}
            {asking && store && <PasscodeDialog store={store} onClose={() => setAsking(false)} onUnlocked={() => { setAsking(false); set(true, true); }} />}
          </>
        )}
      </div>
    </main>
  );
}
