'use client';
// A comment for the WSTED team: one category, one box. Admins read it under More, Feedback.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { FeedbackKind } from '@/lib/data/types';
import { BTN_PRIMARY, BTN_SECONDARY, BigTitle, NavBar, CARD, ErrorNote, FOCUS, NAV_SPACE, TopBar } from '@/components/resident/ui';
import { isDataError } from '@/components/resident/helpers';
import { useResident } from '@/components/resident/useResident';
import { RULES } from '@/lib/rules/config';
import { FEEDBACK_KINDS } from '@/lib/rules/feedback';

function problem(e: unknown): string {
  if (isDataError(e) && e.code === 'rate_limited') return `You’ve sent ${RULES.feedbackPerHour} comments in the last hour. Try again a little later. Your comment is still here.`;
  if (isDataError(e) && e.code === 'bad_feedback') return 'Choose what it’s about and write a comment, then send.';
  return 'We couldn’t save your comment. Check your signal and try again later. It’s still here.';
}

export default function FeedbackPage() {
  const { store } = useResident();
  const [kind, setKind] = useState<FeedbackKind | ''>('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Next keeps this page alive after you leave it, so the thank-you must not greet the next comment.
  const done = useRef(false);
  useEffect(() => () => { if (done.current) { done.current = false; setSent(false); } }, []);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!store || busy) return;
    if (!kind || !text.trim()) { setError('Choose what it’s about and write a comment, then send.'); return; }
    setBusy(true); setError(null);
    try {
      await store.sendFeedback({ kind, text });
      setKind(''); setText(''); setSent(true); done.current = true;
    } catch (err) { setError(problem(err)); } finally { setBusy(false); }
  }

  if (sent) {
    return (
      <main className="flex min-h-dvh flex-1 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div role="status" className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <h1 className="display">Thank you</h1>
          <p>Our team will read it.</p>
        </div>
        <div className="flex flex-col gap-3">
          <Link href="/r" className={`${BTN_PRIMARY} ${FOCUS}`}>Back to the map</Link>
          <button type="button" onClick={() => { done.current = false; setSent(false); }} className={`${BTN_SECONDARY} ${FOCUS}`}>Send another</button>
        </div>
      </main>
    );
  }

  return (
    <main className={`flex min-h-dvh flex-1 flex-col ${NAV_SPACE}`}>
      <TopBar />
      <form onSubmit={send} noValidate className="flex flex-1 flex-col gap-3.5 px-5 pt-4">
        <BigTitle second={<span className="text-[0.86em]">Tell us what you see</span>}>Feedback</BigTitle>
        <fieldset className={`${CARD} mt-1 overflow-hidden`}>
          <legend className="sr-only">What is it about?</legend>
          {FEEDBACK_KINDS.map((k) => (
            <label key={k.value} className="group flex min-h-12 cursor-pointer items-center justify-between gap-3 pl-[18px] has-checked:font-bold has-focus-visible:outline-2 has-focus-visible:-outline-offset-4 has-focus-visible:outline-ink">
              <input type="radio" name="kind" value={k.value} checked={kind === k.value} onChange={() => setKind(k.value)} className="sr-only" />
              <span className="flex min-h-12 flex-1 items-center justify-between gap-3 border-t border-rule py-2 pr-[18px] text-[17px] leading-snug tracking-tight group-first-of-type:border-t-0">
                {k.label}
                {kind === k.value && <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-1 flex-col gap-3">
          <label htmlFor="feedback-text" className="sr-only">Your comment</label>
          <textarea id="feedback-text" value={text} maxLength={RULES.feedbackMaxLength} onChange={(e) => setText(e.target.value)} aria-describedby="feedback-note" placeholder="Your comment" className={`${CARD} min-h-32 w-full flex-1 border border-quiet/60 px-[18px] py-4 text-[17px] placeholder:text-quiet ${FOCUS}`} />
          <p id="feedback-note" className="text-sm text-quiet">Our team reads these. We can’t reply here, so please leave out personal details.</p>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button type="submit" disabled={busy || !store} className={`${BTN_PRIMARY} ${FOCUS} shrink-0`}>{busy ? 'Sending…' : 'Send'}</button>
      </form>
      <NavBar current="feedback" />
    </main>
  );
}
