'use client';
// About, opened from the top right of every resident screen. It ends with the terms and the way in for the team.
// The project, the steps and the promises come from the intro page, so the two never say different things.
import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AdminButton } from '@/components/AdminButton';
import { useStore } from '@/components/useStore';
import { TERMS } from '@/lib/rules/terms';
import { PROJECT, STEPS, STUDIO, WONT } from './Intro';
import { Out } from './Out';
import { BTN_PRIMARY, BigTitle, CARD, CloseIcon, FOCUS, ROUND, TopBar } from './ui';

const ROW = `flex h-14 w-full items-center gap-3 pl-[18px] pr-3.5 text-left text-[17px] font-semibold tracking-tight disabled:opacity-40 ${FOCUS} focus-visible:-outline-offset-4`;
const Next = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ml-auto text-quiet"><path d="M9.5 6l6 6-6 6" /></svg>;

const READING = [
  ['What our shoes pick up from New York sidewalks', 'https://www.mmm.edu/live/news/4621-student-professor-team-publish-study-of-fecal'],
  ['How dog waste gets into our water', 'https://www.nyc.gov/assets/dep/downloads/pdf/water/wastewater/safe-disposal-harmful-products/operation-poop-2.pdf'],
  ['Parasites at US dog parks', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7268625'],
  ['Parasites in New York’s free-roaming cats', 'https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0351437'],
] as const;
const HELP = ['Pick up every time, and bag it.', 'Use the app to log what you see.', 'Share WSTED with friends and neighbors.', 'Tell us what you think, under Feedback in the app.'];
const ROADMAP = [
  ['Measure.', 'Build a working prototype that measures pet waste in the neighborhood.'],
  ['Understand.', 'Add smarter systems to manage the data.'],
  ['Triage.', 'Sort spots by what needs cleaning first.'],
  ['Request.', 'Send 311 requests to the City.'],
  ['Clean.', 'Start a community volunteer cleaning service, with dispatch.'],
  ['Share.', 'Give private and municipal waste companies data and analytics for clean-up.'],
] as const;

/** One picture of the app for each of the STEPS, taken with made-up spots, a drawn photo and a plain street grid. Take them again when these screens change. */
const SCREENS = [
  ['log', 'The Log waste screen: your photo, the place on a map, and a Send button.'],
  ['map', 'The map with 4 sample spots nearby and one that was cleaned.'],
  ['again', 'Spot logged, with a Log another button.'],
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className={`${CARD} flex flex-col gap-2.5 p-5 leading-snug`}><h2 className="text-[17px] font-bold leading-tight tracking-tight">{title}</h2>{children}</section>;
}
function Numbered({ items }: { items: readonly { key: string; text: ReactNode }[] }) {
  return <ol className="flex flex-col gap-2.5">{items.map(({ key, text }, i) => <li key={key} className="flex gap-3.5"><span aria-hidden="true" className="w-3.5 shrink-0 font-bold text-quiet">{i + 1}</span><span>{text}</span></li>)}</ol>;
}
const Plain = ({ items }: { items: readonly string[] }) => <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-quiet">{items.map((t) => <li key={t}>{t}</li>)}</ul>;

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
        <BigTitle>Getting our sh*t together</BigTitle>
        {/* The 311 count is for 2026 up to December 22, from NYC Open Data. Change the number and the date together. */}
        <p>Let’s be honest: there’s too much pet waste on our sidewalks, and it’s disgusting. It’s a growing problem in Williamsburg and Greenpoint. Our neighbors made <Out href="https://data.cityofnewyork.us/d/erm2-nwe9">68 dog waste complaints to 311</Out> in 2026, as of December 22. That’s more than in any of the three years before.</p>
        <p>We want to help keep our community clean, and set an example that other New York neighborhoods can use. We’re the WaterBoys, a local design studio, and we’re putting what we know about innovation and design to work on this local problem. Or at least we’re going to try.</p>
        <Section title={PROJECT.title}>{PROJECT.text.map((t) => <p key={t}>{t}</p>)}</Section>
        <Section title="How it works">
          <ol className="flex flex-col gap-5 pt-1">
            {STEPS.map((t, i) => (
              <li key={t} className="flex items-center gap-4">
                <Image src={`/about/${SCREENS[i][0]}.webp`} alt={SCREENS[i][1]} width={390} height={844} unoptimized className="h-auto w-[42%] max-w-44 shrink-0 rounded-[20px] border border-rule" />
                <div><span aria-hidden="true" className="mb-1 block text-2xl font-bold leading-none text-quiet">{i + 1}</span>{t}</div>
              </li>
            ))}
          </ol>
        </Section>
        <Section title="Research and education">
          <p>Research on pet waste in cities keeps shaping the app: its design, its features and the impact we want it to have. If you’re curious, start here.</p>
          <ul>{READING.map(([title, href]) => <li key={href}><Out href={href} className="flex min-h-11 items-center">{title}</Out></li>)}</ul>
          <p>More in <Link href="/r/about/faq" className={`underline underline-offset-4 ${FOCUS}`}>the FAQ</Link>.</p>
        </Section>
        <Section title="What you can do to help"><Plain items={HELP} /></Section>
        <Section title="Team">
          <p>WSTED is made by <Out href={STUDIO}>the WaterBoys</Out>, a hybrid research, innovation, and venture studio. Working at the intersection of green tech and industrial innovation, we focus on designing physical objects, services, and ventures for a world in search of new perspectives. With a team of industry specialists, researchers, technologists, and makers, we explore new design opportunities and make those perspectives tangible.</p>
          <p>WSTED grew out of our research into waste and local communities. <Out href={`${STUDIO}/projects/wsted---pet-waste`}>See the project</Out>.</p>
        </Section>
        <Section title="Roadmap">
          <p>We’re on the first step. The rest is where we want to go, and it may change as we learn.</p>
          <Numbered items={ROADMAP.map(([name, text]) => ({ key: name, text: <><b className="font-semibold">{name}</b> {text}</> }))} />
        </Section>
        <Section title="WSTED won’t"><Plain items={WONT} /></Section>
        <Section title="Contact">
          <p>Questions or ideas? Use <Link href="/r/feedback" className={`underline underline-offset-4 ${FOCUS}`}>Feedback</Link> in the app, or find us at <Out href={STUDIO}>itsthewaterboys.com</Out> and <Out href="https://www.instagram.com/itsthewaterboys">@itsthewaterboys</Out>.</p>
        </Section>
        <div className={`${CARD} mt-auto overflow-hidden`}>
          <Link href="/r/about/faq" className={ROW}>Read the FAQ<Next /></Link>
          <div className="ml-[18px] border-t border-rule" />
          <Link href="/r/whats-new" className={ROW}>What’s new<Next /></Link>
          <div className="ml-[18px] border-t border-rule" />
          <button type="button" onClick={() => setTerms(true)} className={ROW}>Read the terms<Next /></button>
          <div className="ml-[18px] border-t border-rule" />
          <Link href="/pilot" className={ROW}>For buildings and the City<Next /></Link>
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
