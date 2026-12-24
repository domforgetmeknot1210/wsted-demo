'use client';
// The questions behind About. Each one opens when tapped. Answers about data must match lib/rules/terms.ts, and each fact
// about pet waste links to the page it came from (checked Dec 24, 2026).
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Out } from './Out';
import { BigTitle, CARD, CloseIcon, FOCUS, ROUND, TopBar } from './ui';

const URLS = {
  city311: 'https://portal.311.nyc.gov/article/?kanumber=KA-02247',
  disposal: 'https://www.nyc.gov/site/dsny/what-we-do/cleaning/animal-waste.page',
  dogParks: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7268625',
  roundworm: 'https://www.cdc.gov/toxocariasis/',
  cats: 'https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0351437',
  toxoplasmosis: 'https://www.cdc.gov/toxoplasmosis/about/',
  water: 'https://www.nyc.gov/assets/dep/downloads/pdf/water/wastewater/safe-disposal-harmful-products/operation-poop-2.pdf',
  algae: 'https://www.epa.gov/system/files/documents/2023-01/bmp-pet-waste-management.pdf',
  puddles: 'https://phys.org/news/2023-02-bacteria-high-amounts-dog-feces.html',
  shoes: 'https://www.mmm.edu/live/news/4621-student-professor-team-publish-study-of-fecal',
  law: 'https://intro.nyc/local-laws/2026-139',
  creek: 'https://pubs.usgs.gov/publication/sir20225068/full',
  watersheds: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5402417',
  playAreas: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7228133',
};

const GROUPS: { title: string; items: { q: string; a: ReactNode }[] }[] = [
  {
    title: 'Your data',
    items: [
      { q: 'What do you save?', a: 'The photo, place and time of each spot you log, plus any feedback you send and when you agreed to the terms. Your phone gets a random number that keeps your logs together. We don’t ask for your name or email. The terms, at the foot of About, have the full list.' },
      { q: 'Who sees my photo?', a: 'Only our team. We delete it about a day after you send it. Anyone can see the place and time on the map.' },
      { q: 'Do you sell my data?', a: 'No. We won’t sell people’s data. Later, we’d like to share clean-up data with waste companies, such as where waste builds up.' },
    ],
  },
  {
    title: 'Using WSTED',
    items: [
      { q: 'Will the spot I log get cleaned?', a: 'We can’t promise that yet. Sending out clean-ups is on our roadmap.' },
      { q: 'Is WSTED a City service?', a: <>No. To make an official complaint, <Out href={URLS.city311}>use 311</Out>.</> },
      { q: 'Where should I throw pet waste away?', a: <>Tie the bag and <Out href={URLS.disposal}>put it in a litter basket or your household trash</Out>, or use a drop-off point on the map. Picking up after your dog is the law, and the fine is up to $250.</> },
    ],
  },
  {
    title: 'Why it matters',
    items: [
      { q: 'Can pet waste make people sick?', a: <>It can. A study of 288 US dog parks found <Out href={URLS.dogParks}>a dog with an intestinal parasite at 85% of them</Out>, and some of those parasites can infect people. Many people with <Out href={URLS.roundworm}>roundworm</Out> never feel sick, but severe cases are more likely in young children.</> },
      { q: 'What about cats?', a: <>Cat waste counts too. Researchers found <Out href={URLS.cats}>roundworm in 54% of 87 free-roaming cats</Out> in New York City. Cat waste can also spread <Out href={URLS.toxoplasmosis}>toxoplasmosis</Out>, which can be serious during pregnancy and for people with weak immune systems. If you have a cat, change the litter every day, bag it and put it in the trash.</> },
      { q: 'What does it do to our water?', a: <>Rain washes it into storm drains, with <Out href={URLS.water}>bacteria and viruses that can make people sick and close beaches</Out>. It also <Out href={URLS.algae}>feeds weeds and algae</Out>.</> },
      { q: 'Does it follow us home?', a: <>Bacteria can. Alessandra Leri and Marjan Khan of Marymount Manhattan College found <Out href={URLS.puddles}>about 31,000 fecal bacteria per 100 milliliters</Out> in puddles on Upper East Side sidewalks. The federal limit for beaches is 110. They found the bacteria <Out href={URLS.shoes}>on shoes and indoor floors</Out> too.</> },
      { q: 'What is the City doing?', a: <>A <Out href={URLS.law}>2026 law</Out> calls for at least 1,200 dog waste bag dispensers on public litter baskets.</> },
      {
        q: 'Where can I read more?',
        a: (
          <ul className="flex flex-col gap-2.5">
            <li><Out href={URLS.creek}>Alley Creek, Queens</Out>, US Geological Survey: tracing where waste in the water comes from.</li>
            <li><Out href={URLS.watersheds}>Nutrients in city watersheds</Out>, PNAS: how lawns and pets affect urban water.</li>
            <li><Out href={URLS.playAreas}>Roundworm in New York play areas</Out>, PLOS Neglected Tropical Diseases: DNA tests pointed to cats.</li>
          </ul>
        ),
      },
    ],
  },
];

export function Faq() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <TopBar aside={<Link href="/r/about" aria-label="Back to About" className={`${ROUND} ${FOCUS}`}><CloseIcon /></Link>} />
      <div className="flex flex-1 flex-col gap-3.5 px-5 pt-4">
        <BigTitle>FAQ</BigTitle>
        {GROUPS.map(({ title, items }) => (
          <section key={title} className={`${CARD} overflow-hidden pt-5`}>
            <h2 className="px-5 pb-1 text-[17px] font-bold tracking-tight">{title}</h2>
            {items.map(({ q, a }) => (
              <details key={q} className="group mx-5 border-t border-rule first-of-type:border-t-0">
                <summary className={`flex min-h-14 cursor-pointer list-none items-center gap-3 py-2.5 font-semibold leading-snug [&::-webkit-details-marker]:hidden ${FOCUS}`}>
                  {q}
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ml-auto shrink-0 text-quiet group-open:rotate-180"><path d="M6 9.5l6 6 6-6" /></svg>
                </summary>
                <div className="pb-5 leading-snug">{a}</div>
              </details>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
