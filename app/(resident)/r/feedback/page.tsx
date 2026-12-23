'use client';
// A comment for the WSTED team: one category, one box. Admins read it under More, Feedback.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { FeedbackKind } from '@/lib/data/types';
import { BTN_PRIMARY, BTN_SECONDARY, ErrorNote, FOCUS, PageHeader } from '@/components/resident/ui';
import { isDataError } from '@/components/resident/helpers';
import { useResident } from '@/components/resident/useResident';
import { RULES } from '@/lib/rules/config';
import { FEEDBACK_KINDS } from '@/lib/rules/feedback';

const FIELD = `w-full rounded-[10px] border border-ink bg-card px-3.5 text-base ${FOCUS}`;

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
          <h1 className="text-3xl font-bold">Thank you</h1>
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
    <main className="flex flex-1 flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <PageHeader title="Send feedback" />
      <form onSubmit={send} noValidate className="mx-5 flex flex-1 flex-col gap-4">
        <p>WSTED gets better when neighbors tell us what they see.</p>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="feedback-kind" className="font-semibold">What is it about?</label>
          <select id="feedback-kind" value={kind} onChange={(e) => setKind(e.target.value as FeedbackKind | '')} className={`${FIELD} h-[52px]`}>
            <option value="">Choose one</option>
            {FEEDBACK_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="feedback-text" className="font-semibold">Your comment</label>
          <textarea id="feedback-text" value={text} maxLength={RULES.feedbackMaxLength} onChange={(e) => setText(e.target.value)} aria-describedby="feedback-note" className={`${FIELD} min-h-44 py-3`} />
          <p id="feedback-note" className="text-sm text-quiet">Our team reads these. We can’t reply here, so please leave out personal details.</p>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <button type="submit" disabled={busy || !store} className={`${BTN_PRIMARY} ${FOCUS} mt-auto shrink-0`}>{busy ? 'Sending…' : 'Send'}</button>
      </form>
    </main>
  );
}
