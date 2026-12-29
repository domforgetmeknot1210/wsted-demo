// The pilot, for the people who look after buildings and for city groups. No building has signed up yet, so nothing here
// may suggest clients or results. The price is left out (this code is public). There is no form until we know where its
// messages would go. Keep the words in step with the pilot page on the studio's website.
import type { ReactNode } from 'react';
import Link from 'next/link';
import { STUDIO } from '@/lib/ui/studio';
import { Out } from '@/components/resident/Out';
import { BTN_PRIMARY, CARD, CloseIcon, FOCUS, ROUND, TopBar } from '@/components/resident/ui';
import { SampleReport } from './SampleReport';

// Text here is sized in rem and buttons grow with their words, so the page holds up when a phone's text is set large.
const BUTTON = `${BTN_PRIMARY} ${FOCUS} h-auto! min-h-[58px] px-[16px]! py-3 text-center text-[min(1.125rem,7vw)]! leading-tight`;

const CITY_RULES = 'https://www.nyc.gov/site/dsny/what-we-do/cleaning/animal-waste.page';

const ROUND_STEPS = [
  ['We find it.', 'We walk your sidewalk, tree pits and curb, and number each spot in chalk that washes off.'],
  ['We clean it.', 'We pick up every spot and take the waste away with us. Your super doesn’t have to touch it.'],
  ['We show you.', 'You get before and after photos, and a log of where and when we cleaned.'],
] as const;
const CITY_IDEAS = [
  'See where waste builds up, and where it keeps coming back after a clean-up.',
  'Choose where a bag dispenser, a litter basket or a sign could help most.',
  'Try weekly rounds on a few blocks, and count what changes.',
];

function Section({ id, title, second, className = '', children }: { id?: string; title: string; second: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className={`${CARD} flex min-w-0 flex-col gap-4 p-[20px] leading-snug md:p-6 lg:p-8 [&_li]:text-pretty [&_p]:text-pretty ${className}`}>
      <h2 className="text-[clamp(1.5rem,7.2vw,1.75rem)] font-bold leading-[1.05] text-balance tracking-tight">{title}<span className="block text-quiet"> {second}</span></h2>
      {children}
    </section>
  );
}

export function Pilot() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))] md:max-w-3xl lg:max-w-5xl">
      <TopBar aside={<Link href="/r/about" aria-label="Back to About" className={`${ROUND} ${FOCUS}`}><CloseIcon /></Link>} />
      <div className="grid grid-cols-1 gap-3.5 px-[20px] pt-4 md:grid-cols-2 lg:gap-5 lg:pt-10">
        <header className="flex flex-col items-start gap-4 pb-2 md:col-span-2 md:pb-6 lg:gap-6 lg:pb-8">
          <h1 className="display md:text-[60px]! lg:text-[72px]!">Dog waste out front?<span className="block text-quiet"> We’ll clean it every week.</span></h1>
          <p className="max-w-xl text-pretty lg:text-xl">WSTED is starting a pilot: a weekly dog waste clean-up for apartment buildings in Williamsburg. We clear your sidewalk, tree pits and curb, and send you photos and a log. We’re looking for the first buildings to try it with.</p>
          <a href="#contact" className={`${BUTTON} md:w-auto! md:px-10!`}>Ask about the pilot</a>
        </header>

        <Section title="One round a week." second="Three things done.">
          <ol className="flex flex-col gap-3.5">
            {ROUND_STEPS.map(([name, text], i) => <li key={name} className="flex gap-3.5"><span aria-hidden="true" className="w-3.5 shrink-0 font-bold text-quiet">{i + 1}</span><span><b className="font-semibold">{name}</b> {text}</span></li>)}
          </ol>
        </Section>
        <Section title="It’s on the owner." second="Whoever’s dog it was.">
          <p>In New York, property owners are responsible for removing animal waste from the public areas by their building, even when it isn’t from their own pet. Waste left there can mean a ticket.</p>
          <p>That covers the sidewalk, tree pits and grass strips, open front yards, and the gutter up to 18 inches from the curb.</p>
          <p><Out href={CITY_RULES} className="inline-flex min-h-11 items-center">Read the City’s animal waste rules</Out></p>
        </Section>
        <Section title="Your weekly report." second="Every spot, on record." className="md:col-span-2">
          <p className="max-w-xl">Week by week, the log also shows where waste keeps coming back, so you know which corner needs attention.</p>
          <SampleReport />
        </Section>
        <Section title="For the City." second="And the groups that work with it.">
          <p>If you work for a city agency, a community board, a parks group or a business improvement district, we’d like to try this with you too. Together we could:</p>
          <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-quiet">{CITY_IDEAS.map((t) => <li key={t}>{t}</li>)}</ul>
          <p>Neighbors in Williamsburg and Greenpoint already log spots on <Link href="/r" className={`underline underline-offset-4 ${FOCUS}`}>our public map</Link>. It shows places and times, never their photos. WSTED is a community project, not a City service.</p>
        </Section>
        <Section title="Ask about the pilot." second="We’re starting small." id="contact" className="scroll-mt-4">
          <p>There’s one weekly price per building, and you can stop anytime. Ask us and we’ll tell you the price.</p>
          <p>Tell us where your building or area is, what your role is, and where you see the most waste.</p>
          <a href={STUDIO} target="_blank" rel="noopener" className={`${BUTTON} mt-auto`}>Find us at itsthewaterboys.com</a>
          <p className="text-center text-[0.9375rem]">Or on Instagram, <Out href="https://www.instagram.com/itsthewaterboys" className="inline-flex min-h-11 items-center">@itsthewaterboys</Out></p>
        </Section>
      </div>
      <a href={STUDIO} target="_blank" rel="noopener" className={`mx-auto mt-6 flex min-h-11 items-center gap-2.5 text-[0.9375rem] ${FOCUS}`}>
        <span aria-hidden="true" className="wb-mark h-[29px] w-[35px]" />
        <span>Made by <span className="underline underline-offset-4">the WaterBoys</span></span>
      </a>
    </main>
  );
}
