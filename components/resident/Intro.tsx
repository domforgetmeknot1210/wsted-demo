'use client';
// The page after Enter: what WSTED is, what it will and won't do, and the terms. Every promise here must be true of the
// app (checked Dec 22); change the words when the app changes.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { TERMS } from '@/lib/rules/terms';

const STUDIO = 'https://itsthewaterboys.com';
const RING = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-card';
const BAR = `flex h-[60px] w-full shrink-0 items-center justify-center rounded-[10px] bg-card text-lg font-semibold text-ink disabled:opacity-45 ${RING}`;

const WILL = [
  'Put your spot on the map right away. Our team checks it after.',
  'Show your photo only to our team, and delete it after a day.',
];
const WONT = [
  'Ask for your name or email.',
  'Track you between logs. We save the place where you log waste, and that place is public.',
  'Promise that every spot gets cleaned. We’re still learning.',
];

/** Full-screen black, like the opening screen before it. The phone's own top bar goes black with it. */
function Dark({ children }: { children: ReactNode }) {
  useEffect(() => {
    const bar = document.querySelector('meta[name="theme-color"]');
    const was = bar?.getAttribute('content');
    if (!bar || !was) return;
    bar.setAttribute('content', '#000000');
    return () => bar.setAttribute('content', was);
  }, []);
  return (
    <main className="fixed inset-0 z-40 overflow-y-auto bg-ink text-card">
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">{children}</div>
    </main>
  );
}

function Terms({ onBack }: { onBack: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  return (
    <Dark>
      <h1 ref={title} tabIndex={-1} className="text-3xl font-semibold outline-none">Terms</h1>
      <p className="mt-2">These are draft terms for a prototype.</p>
      {TERMS.map((t) => (
        <section key={t.title} className="mt-5">
          <h2 className="font-semibold">{t.title}</h2>
          <p className="mt-0.5">{t.text}</p>
        </section>
      ))}
      <div className="sticky bottom-0 mt-6 bg-ink pt-3"><button type="button" onClick={onBack} className={BAR}>Back</button></div>
    </Dark>
  );
}

/** With `onAgree`: the first visit, with the box to tick. Without: the same page again, opened from About. */
export function Intro({ onAgree }: { onAgree?: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [terms, setTerms] = useState(false);
  if (terms) return <Terms onBack={() => setTerms(false)} />;
  const termsLink = (words: string) => <button type="button" onClick={() => setTerms(true)} className={`inline-flex min-h-11 items-center underline underline-offset-4 ${RING}`}>{words}</button>;

  return (
    <Dark>
      <span role="img" aria-label="WSTED" className="wsted-mark h-[60px] w-[62px]" />
      <h1 className="mt-4 text-[28px] font-semibold leading-[1.12] tracking-tight">A community project for cleaner streets</h1>
      <p className="mt-3">WSTED is a community app and service for dog waste. Neighbors log what they see, and the map is open to everyone. It’s a prototype from the WaterBoys. We want to learn how a neighborhood can look after its streets together, and help make pet waste a bigger priority for the city.</p>

      <h2 className="mt-5 font-semibold">WSTED will</h2>
      <ul className="mt-1.5 flex flex-col gap-2 text-[15px] leading-snug">
        {WILL.map((t) => <li key={t} className="flex gap-3"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" className="mt-0.5 shrink-0"><path d="M2.5 8.5l3.6 3.6L13.5 4" /></svg>{t}</li>)}
      </ul>
      <h2 className="mt-4 font-semibold">WSTED won’t</h2>
      <ul className="mt-1.5 flex flex-col gap-2 text-[15px] leading-snug">
        {WONT.map((t) => <li key={t} className="flex gap-3"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2.2" className="mt-0.5 shrink-0"><path d="M3 8h10" /></svg>{t}</li>)}
      </ul>

      <div className="mt-auto flex flex-col pt-5">
        {onAgree ? (
          <>
            <div className="mb-2 flex items-center">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 whitespace-nowrap pr-1.5">
                <input type="checkbox" aria-label="I agree to the terms" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className={`size-6 shrink-0 accent-brand ${RING}`} />
                I agree to the
              </label>
              {termsLink('terms')}
            </div>
            <button type="button" disabled={!agreed} onClick={onAgree} className={BAR}>Continue</button>
          </>
        ) : (
          <>
            <div className="mb-2">{termsLink('Read the terms')}</div>
            <Link href="/r" className={BAR}>Back to the map</Link>
          </>
        )}
        <a href={STUDIO} target="_blank" rel="noopener" className={`mx-auto mt-3 flex min-h-11 items-center gap-2.5 text-sm ${RING}`}>
          <span aria-hidden="true" className="wb-mark h-[29px] w-[35px]" />
          <span>Made by <span className="underline underline-offset-4">the WaterBoys</span></span>
        </a>
      </div>
    </Dark>
  );
}
