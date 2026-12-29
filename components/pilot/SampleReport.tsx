// A made-up weekly report, so a building can see what it would get. Everything here is a sample and says so on the page.
import type { ReactNode } from 'react';
import { SpotIcon } from '@/components/resident/ui';

/** `at` is where the mark sits on the drawing, in percent from its left and top. */
const SPOTS = [
  { place: 'Tree pit, left of the door', note: 'Third week in a row', time: '8:10 AM', at: [21, 68] },
  { place: 'Sidewalk by the entrance', note: 'New this week', time: '8:16 AM', at: [41, 54] },
  { place: 'Tree pit, right of the door', note: 'New this week', time: '8:24 AM', at: [69, 68] },
  { place: 'Curb by the corner', note: 'Second time this month', time: '8:31 AM', at: [86, 75] },
] as const;

function Street() {
  return (
    <div className="relative self-start overflow-hidden rounded-[20px]">
      <svg viewBox="0 0 640 420" role="img" aria-label="Sample map of a building front, with four cleaned spots along the sidewalk and curb" className="block h-auto w-full bg-[#E9E9EB]">
        <path d="M0 0H640V196H0z" fill="#D2D2D7" />
        <path d="M0 196H640" stroke="#A9A9B0" strokeWidth="3" />
        <path d="M284 180h72v16h-72z" fill="#77777E" />
        <path d="M80 198V312M160 198V312M240 198V312M320 198V312M400 198V312M480 198V312M560 198V312M0 255H640" stroke="#D6D6DB" strokeWidth="2" />
        <path d="M0 312H640V321H0z" fill="#B9B9C0" />
        <path d="M0 321H640V420H0z" fill="#D9D9DE" />
        <g fill="#C3C3CA"><rect x="92" y="262" width="56" height="44" rx="4" /><rect x="412" y="262" width="56" height="44" rx="4" /></g>
        <path d="M0 398H640" stroke="#FFFFFF" strokeWidth="4" strokeDasharray="26 20" />
      </svg>
      <div aria-hidden="true" className="text-[0.9375rem] font-semibold">
        <span className="absolute left-1/2 top-[21%] -translate-x-1/2 -translate-y-1/2">Building</span>
        <span className="absolute bottom-[6%] left-[4%]">Street</span>
        {SPOTS.map(({ place, at: [left, top] }, i) => (
          <span key={place} className="absolute flex -translate-x-4 -translate-y-1/2 items-center" style={{ left: `${left}%`, top: `${top}%` }}><SpotIcon mark="cleaned" />{i + 1}</span>
        ))}
      </div>
    </div>
  );
}

/** One tree pit and its chalk mark, drawn. `children` is what lies inside the chalk ring. */
function TreePit({ caption, label, children }: { caption: string; label: string; children?: ReactNode }) {
  return (
    <figure>
      <svg viewBox="140 20 440 270" role="img" aria-label={label} className="block h-auto w-full rounded-[20px] bg-[#737379]">
        <path d="M0 118H600M0 262H600M190 0V340M430 0V340" stroke="#5C5C62" strokeWidth="4" />
        <rect x="36" y="34" width="250" height="200" rx="6" fill="#38383C" /><circle cx="180" cy="134" r="40" fill="#0F0F11" />
        <g fill="none" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round">
          <path d="M392 118C452 104 500 138 496 188C492 240 430 260 384 244C338 228 326 180 348 146C360 128 376 120 402 117" />
          <path d="M524 84L542 70V126" />
        </g>
        {children}
      </svg>
      <figcaption className="pt-2 font-semibold">{caption}</figcaption>
    </figure>
  );
}

export function SampleReport() {
  return (
    <>
      <p className="self-start rounded-full border-2 border-ink px-4 py-1.5 text-[0.9375rem] font-semibold">Sample, not a real building</p>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:gap-8">
        <Street />
        <div>
          <h3 className="text-[1.0625rem] font-bold tracking-tight">Your building, week 3</h3>
          <p className="text-quiet">4 spots found, 4 cleaned</p>
          <ol className="mt-1.5 tabular-nums">
            {SPOTS.map(({ place, note, time }, i) => (
              <li key={place} className="flex flex-wrap items-center gap-x-[12px] gap-y-1 border-t border-rule py-3 first:border-t-0">
                <SpotIcon mark="cleaned" />
                <span className="min-w-0 flex-[1_1_7rem]"><span className="block font-semibold tracking-tight">{i + 1}. {place}</span><span className="block text-[0.9375rem] text-quiet">{note}</span></span>
                <span className="ml-auto shrink-0 text-right text-[0.9375rem]">Cleaned<span className="block text-quiet">{time}</span></span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:gap-5 lg:gap-8">
        <TreePit caption="Before" label="Drawing of dog waste beside a tree pit, circled in chalk and numbered 1">
          <g fill="none" stroke="#000000" strokeLinecap="round"><path d="M384 196C398 206 418 204 432 192" strokeWidth="26" /><path d="M446 158L456 150" strokeWidth="20" /></g>
        </TreePit>
        <TreePit caption="After" label="Drawing of the same place after cleaning, with only the chalk circle and number left" />
      </div>
      <p className="text-[0.9375rem] text-quiet">These are drawings. Your report would use real photos of your building.</p>
    </>
  );
}
