'use client';
// Crew photos whose chalk doesn't match what was tapped, one at a time. What the crew member tapped stays the record:
// this only asks an admin to look. Samples build only, and nothing here is saved.
import { useState } from 'react';
import { BigTitle, BTN_SECONDARY, CARD, FOCUS, NAV_SPACE } from '@/components/resident/ui';
import { chalkFlags, chalkWords, readChalk } from '@/lib/rules/chalkCheck';
import { CHALK_SAMPLES, type ChalkSample } from '@/lib/seed/chalkSamples';

const BTN = 'h-[52px] flex-1 rounded-full px-3 text-[17px] font-semibold tracking-tight';
const TO_LOOK = CHALK_SAMPLES.map((s) => ({ s, seen: readChalk(s.answer) })).filter(({ s, seen }) => chalkFlags(s.tap, seen).length > 0);

/** A stand-in for the photo: sidewalk, a chalk ring with its number, and the tick or the waste. */
function Drawing({ drawn }: { drawn: ChalkSample['drawn'] }) {
  const { waste, tick, number } = drawn;
  return (
    <svg viewBox="0 0 320 200" role="img" aria-label={`Drawing of a sidewalk with a chalk ring, number ${number}${tick ? ', a tick' : ''}${waste ? ' and waste' : ''}`} className="block w-full rounded-3xl bg-[#C9C9CE]">
      <path d="M0 66h320M0 158h320M106 0v66M214 66v92M70 158v42" className="fill-none stroke-[#AEAEB4]" strokeWidth="3" />
      <ellipse cx="118" cy="108" rx="62" ry="46" className="fill-none stroke-white" strokeWidth="7" strokeDasharray="60 2 34 3" strokeLinecap="round" />
      {waste && <path d="M90 124c-6-14 8-20 14-18 0-12 14-18 20-10 8-2 14 6 11 12 10 2 12 14 4 18-12 5-40 6-49-2z" className="fill-[#4A3A30]" />}
      <text x="222" y="128" textAnchor="middle" className="fill-white text-[56px] font-bold">{number}</text>
      {tick && <path d="M262 104l14 18 26-42" className="fill-none stroke-white" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

export function ChalkReview() {
  const [at, setAt] = useState(0);
  const [note, setNote] = useState('');
  const now = TO_LOOK[at];
  const left = TO_LOOK.length - at;
  function next(words: string) { setNote(words); setAt(at + 1); window.scrollTo(0, 0); }

  return (
    <main className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-5 pt-4 ${NAV_SPACE} lg:pb-10`}>
      <BigTitle second={left ? `${left} to look at` : 'Nothing to look at'}>Crew photos</BigTitle>
      <p className="text-sm text-quiet">The chalk in these doesn’t match what was tapped. The tap stays the record. These are drawings with made-up answers, and nothing is saved.</p>
      <p role="status" className="text-sm font-semibold empty:hidden">{note}</p>
      {now?.seen && (
        <section aria-label="Photo to look at" className={`${CARD} flex flex-col gap-3 p-[18px]`}>
          <Drawing drawn={now.s.drawn} />
          <div>
            <h2 className="text-[22px] font-bold leading-tight tracking-[-0.03em]">Number {now.s.tap.spotNumber}, {now.s.place}</h2>
            <p className="text-sm text-quiet">{now.s.by} {now.s.tap.did === 'cleaned' ? 'marked it cleaned' : 'logged it as waste'}.</p>
          </div>
          <ul className="flex flex-col gap-1">
            {chalkFlags(now.s.tap, now.seen).map((f) => <li key={f} className="font-semibold"><span aria-hidden="true">! </span>{chalkWords(f, now.s.tap, now.seen!)}</li>)}
          </ul>
          <div className="flex gap-2.5">
            <button type="button" onClick={() => next(`Number ${now.s.tap.spotNumber} needs someone to go and look.`)} className={`${BTN} bg-[#E6E6EA] ${FOCUS}`}>Go and look</button>
            <button type="button" onClick={() => next(`Number ${now.s.tap.spotNumber} stays as it was saved.`)} className={`${BTN} bg-ink text-card ${FOCUS}`}>Tap is right</button>
          </div>
        </section>
      )}
      {!now && <button type="button" onClick={() => { setAt(0); setNote(''); }} className={`${BTN_SECONDARY} ${FOCUS}`}>Start again</button>}
    </main>
  );
}
