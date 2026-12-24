'use client';
// About, opened from the top right of every resident screen. It ends with the terms and the way in for the team.
// The words come from the intro page, so the two never say different things.
import { useState } from 'react';
import Link from 'next/link';
import { AdminButton } from '@/components/AdminButton';
import { useStore } from '@/components/useStore';
import { TERMS } from '@/lib/rules/terms';
import { STEPS, STUDIO, WONT } from './Intro';
import { BTN_PRIMARY, BigTitle, CARD, CloseIcon, FOCUS, ROUND, TopBar } from './ui';

const ROW = `flex h-14 w-full items-center gap-3 pl-[18px] pr-3.5 text-left text-[17px] font-semibold tracking-tight disabled:opacity-40 ${FOCUS} focus-visible:-outline-offset-4`;
const HEAD = 'mb-2 text-[17px] font-bold tracking-tight';
const Next = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ml-auto text-quiet"><path d="M9.5 6l6 6-6 6" /></svg>;

export function About() {
  const store = useStore();
  const [terms, setTerms] = useState(false);

  if (terms) {
    return (
      <main className="flex min-h-dvh flex-1 flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <TopBar aside={<button type="button" onClick={() => setTerms(false)} aria-label="Close" className={`${ROUND} ${FOCUS}`}><CloseIcon /></button>} />
        <div className="flex flex-1 flex-col gap-3.5 px-5 pt-4">
          <BigTitle>Terms</BigTitle>
          <p className="text-quiet">These are draft terms for a prototype.</p>
          <div className={`${CARD} flex flex-col gap-5 p-5`}>
            {TERMS.map((t) => <section key={t.title}><h2 className="font-semibold">{t.title}</h2><p className="mt-0.5">{t.text}</p></section>)}
          </div>
          <button type="button" onClick={() => setTerms(false)} className={`${BTN_PRIMARY} ${FOCUS} mt-auto shrink-0`}>Back</button>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-dvh flex-1 flex-col pb-[max(1.125rem,env(safe-area-inset-bottom))]">
      <TopBar aside={<Link href="/r" aria-label="Back to map" className={`${ROUND} ${FOCUS}`}><CloseIcon /></Link>} />
      <div className="flex flex-1 flex-col gap-3.5 px-5 pt-4">
        <h1 className="text-[clamp(30px,9.5vw,40px)] font-bold leading-none tracking-[-0.045em]">A community project for cleaner streets</h1>
        <p>WSTED is a community app and service for dog waste. It’s for neighbors, and anyone who cares about their community and wants to turn a small action into a large impact. Together, we can make pet waste a bigger priority for the city. It’s a prototype from the WaterBoys.</p>
        <section className={`${CARD} p-5`}>
          <h2 className={HEAD}>How it works</h2>
          <ol className="flex flex-col gap-2.5 leading-snug">
            {STEPS.map((t, i) => <li key={t} className="flex gap-3.5"><span aria-hidden="true" className="w-3.5 shrink-0 font-bold text-quiet">{i + 1}</span>{t}</li>)}
          </ol>
        </section>
        <section className={`${CARD} p-5`}>
          <h2 className={HEAD}>WSTED won’t</h2>
          <ul className="flex flex-col gap-2.5 leading-snug">{WONT.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
        <div className={`${CARD} mt-auto overflow-hidden`}>
          <button type="button" onClick={() => setTerms(true)} className={ROW}>Read the terms<Next /></button>
          <div className="ml-[18px] border-t border-rule" />
          <AdminButton store={store} className={ROW}>Team sign-in<Next /></AdminButton>
        </div>
        <a href={STUDIO} target="_blank" rel="noopener" className={`mx-auto flex min-h-11 items-center gap-2.5 text-sm ${FOCUS}`}>
          <span aria-hidden="true" className="wb-mark h-[29px] w-[35px]" />
          <span>Made by <span className="underline underline-offset-4">the WaterBoys</span></span>
        </a>
      </div>
    </main>
  );
}
