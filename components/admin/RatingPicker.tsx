// The admin's two ratings while checking a spot: how big it is and how hard it is to clean.
import type { TagRating } from '@/lib/data/types';
import { CLEANINGS, SIZES } from '@/lib/rules/spots';
import { CLEANING_NOTES, CLEANING_WORDS, SIZE_WORDS } from '@/lib/ui/status';

function Choices<T extends string>({ legend, options, words, value, onChange }: {
  legend: string; options: T[]; words: Record<T, string>; value: T | undefined; onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={legend} className="flex items-center gap-3">
      <span className="w-16 shrink-0 text-sm font-semibold">{legend}</span>
      <div className="grid flex-1 grid-cols-3 rounded-full bg-ink/10 p-[3px]">
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}
            className={`h-11 rounded-full text-sm font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${o === value ? 'bg-ink text-card shadow-[0_3px_10px_rgba(0,0,0,0.25)]' : ''}`}>
            {words[o]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** `note` replaces the line under the choices. Nothing is picked where `value` leaves a rating out. */
export function RatingPicker({ value, onChange, note }: { value: Partial<TagRating>; onChange: (r: Partial<TagRating>) => void; note?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Choices legend="Size" options={SIZES} words={SIZE_WORDS} value={value.size} onChange={(size) => onChange({ ...value, size })} />
      <Choices legend="Cleaning" options={CLEANINGS} words={CLEANING_WORDS} value={value.cleaning} onChange={(cleaning) => onChange({ ...value, cleaning })} />
      {note ? <p className="pl-[76px] text-center text-xs text-quiet">{note}</p>
        : value.cleaning && value.cleaning !== 'easy' && <p className="pl-[76px] text-center text-xs text-quiet">{CLEANING_NOTES[value.cleaning]}</p>}
    </div>
  );
}
