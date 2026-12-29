'use client';
// Holds every resident screen back until this phone has agreed to the current terms: no account is made, no location is
// asked for and nothing is sent before that. Afterwards the screen someone came for opens in the same place.
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { useStore } from '@/components/useStore';
import { TERMS_VERSION } from '@/lib/rules/terms';
import { onConsent, readConsent, writeConsent } from '@/lib/ui/consent';
import { Intro } from './Intro';
import { useResident } from './useResident';

type State = 'unknown' | 'ask' | 'agreed';
const state = (): State => (readConsent() ? 'agreed' : 'ask');
const onServer = (): State => 'unknown';

export function TermsGate({ children }: { children: ReactNode }) {
  const now = useSyncExternalStore(onConsent, state, onServer);
  if (now === 'unknown') return <main className="min-h-dvh flex-1" aria-busy="true" />;
  if (now === 'ask') return <Intro onAgree={() => writeConsent({ version: TERMS_VERSION, at: new Date().toISOString() })} />;
  return <>{children}{!readConsent()?.saved && <KeepRecord />}</>;
}

/** Tells the server once. If that fails, the next visit tries again; nobody is held up or asked twice. */
function KeepRecord() {
  const store = useStore();
  const { me } = useResident();
  const id = me?.role === 'resident' || me?.role === 'volunteer' ? me.id : null;
  useEffect(() => {
    const c = readConsent();
    if (!store || !id || !c || c.saved) return;
    store.acceptTerms(c.version).then(() => writeConsent({ ...c, saved: true })).catch(() => {});
  }, [store, id]);
  return null;
}
