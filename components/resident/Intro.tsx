'use client';
// The page after Enter: what WSTED is, how it works, what it won't do, and the terms. Every promise here must be true of the
// app (checked Dec 22, again after Dom's edits that night); change the words when the app changes.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TERMS } from '@/lib/rules/terms';

export const STUDIO = 'https://itsthewaterboys.com';
const RING = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-card';
const BAR = `flex h-[60px] w-full shrink-0 items-center justify-center rounded-full bg-card text-lg font-semibold text-ink disabled:opacity-45 ${RING}`;

// Shared with About, so the two never say different things.
export const PROJECT = {
  title: 'A community waste management project for cleaner streets',
  text: [
    'WSTED is a community app and service for pet waste management. It’s for all of us: neighbors, and anyone who cares about our community and wants to turn a small action into a large impact.',
    'Each log puts a spot on our shared map. Together, those spots show where pet waste builds up, and can help make it a bigger priority for the city. The map also shows local drop-off points, where you and your neighbors can dispose of pet waste. This is a prototype, and we’re testing it together in Williamsburg and Greenpoint.',
  ],
};
export const STEPS = [
  'Take a photo of the waste in the app and send it.',
  'It goes on the public map right away so neighbors know about it, and our team checks it. Sorting spots and sending out clean-ups are coming soon.',
  'Repeat, and help keep our community clean.',
];
// "Your data" means what is about a person. The places and times of waste are public, and may later go to 311 or a waste
// company; the FAQ (Faq.tsx) says so.
export const WONT = ['Sell your data.', 'Track where you go.', 'Make your photos public.'];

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

/** The first visit, with the box to tick. About (About.tsx) tells the same story later on. */
export function Intro({ onAgree }: { onAgree: () => void }) {
  const [agreed, setAgreed] = useState(false);
  const [terms, setTerms] = useState(false);
  if (terms) return <Terms onBack={() => setTerms(false)} />;
  const termsLink = (words: string) => <button type="button" onClick={() => setTerms(true)} className={`inline-flex min-h-11 min-w-11 items-center underline underline-offset-4 ${RING}`}>{words}</button>;

  return (
    <Dark>
      <span role="img" aria-label="WSTED" className="wsted-mark h-[60px] w-[62px]" />
      <h1 className="mt-4 text-[28px] font-semibold leading-[1.12] tracking-tight">{PROJECT.title}</h1>
      {PROJECT.text.map((t) => <p key={t} className="mt-3">{t}</p>)}

      <h2 className="mt-5 font-semibold">How it works</h2>
      <ol className="mt-1.5 flex list-decimal flex-col gap-1.5 pl-5 text-[15px] leading-snug marker:font-semibold">
        {STEPS.map((t) => <li key={t} className="pl-2">{t}</li>)}
      </ol>
      <h2 className="mt-4 font-semibold">WSTED won’t</h2>
      <ul className="mt-1.5 flex flex-col gap-2 text-[15px] leading-snug">
        {WONT.map((t) => <li key={t} className="flex gap-3"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2.2" className="mt-0.5 shrink-0"><path d="M3 8h10" /></svg>{t}</li>)}
      </ul>

      <div className="mt-auto flex flex-col pt-5">
        <div className="mb-2 flex items-center">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 whitespace-nowrap pr-1.5">
            <input type="checkbox" aria-label="I agree to the terms" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className={`size-6 shrink-0 accent-card ${RING}`} />
            I agree to the
          </label>
          {termsLink('terms')}
        </div>
        <button type="button" disabled={!agreed} onClick={onAgree} className={BAR}>Continue</button>
        <a href={STUDIO} target="_blank" rel="noopener" className={`mx-auto mt-3 flex min-h-11 items-center gap-2.5 text-sm ${RING}`}>
          <span aria-hidden="true" className="wb-mark h-[29px] w-[35px]" />
          <span>Made by <span className="underline underline-offset-4">the WaterBoys</span></span>
        </a>
      </div>
    </Dark>
  );
}
