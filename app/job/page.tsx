'use client';
// The private link: /job#token. What follows # stays in the browser, so the token is in no server log. No account needed.
import { useCallback, useEffect, useState } from 'react';
import { dayWords, JobSheetView } from '@/components/handover/JobSheetView';
import { BTN_PRIMARY, CARD, FOCUS } from '@/components/resident/ui';
import { useStore } from '@/components/useStore';
import { DataError } from '@/lib/data/errors';
import type { JobSheet } from '@/lib/data/types';

type State = { is: 'loading' } | { is: 'off' } | { is: 'failed' } | { is: 'open'; sheet: JobSheet };

export default function JobPage() {
  const store = useStore();
  const [state, setState] = useState<State>({ is: 'loading' });
  const load = useCallback(async () => {
    if (!store) return;
    setState({ is: 'loading' });
    try { setState({ is: 'open', sheet: await store.getJobSheet(window.location.hash.slice(1)) }); } catch (e) {
      setState({ is: e instanceof DataError && e.code === 'not_found' ? 'off' : 'failed' });
    }
  }, [store]);
  useEffect(() => {
    const first = setTimeout(load, 0);
    window.addEventListener('hashchange', load);
    return () => { clearTimeout(first); window.removeEventListener('hashchange', load); };
  }, [load]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-5 pb-10 pt-[max(0.875rem,env(safe-area-inset-top))] lg:max-w-3xl print:max-w-none print:p-0">
      <div className="flex items-center justify-between gap-4">
        <span role="img" aria-label="WSTED" className="wsted-mark h-[46px] w-[48px]" style={{ printColorAdjust: 'exact' }} />
        {state.is === 'open' && state.sheet.expiresAt && <p className="text-right text-sm text-quiet print:hidden">This link works until<br />{dayWords(state.sheet.expiresAt)}</p>}
      </div>
      <h1 className="sr-only">Job sheet</h1>
      {state.is === 'loading' && <p role="status" className="py-6 text-quiet">Loading…</p>}
      {state.is === 'off' && (
        <div role="alert" className={`${CARD} flex flex-col gap-2 p-6`}>
          <p className="text-2xl font-bold leading-tight tracking-[-0.04em]">This link isn’t working.</p>
          <p className="text-quiet">It may have expired or been switched off, or part of it is missing. Ask the person who sent it for a new one.</p>
        </div>
      )}
      {state.is === 'failed' && (
        <div role="alert" className={`${CARD} flex flex-col gap-3 p-6`}>
          <p className="text-2xl font-bold leading-tight tracking-[-0.04em]">Couldn’t load the job sheet.</p>
          <p className="text-quiet">Check your signal, then try again.</p>
          <button type="button" onClick={load} className={`${BTN_PRIMARY} ${FOCUS}`}>Try again</button>
        </div>
      )}
      {state.is === 'open' && <JobSheetView sheet={state.sheet} />}
    </main>
  );
}
