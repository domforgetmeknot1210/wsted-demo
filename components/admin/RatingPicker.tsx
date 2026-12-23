// The admin's two ratings while checking a spot: how big it is and how hard it is to clean.
import type { TagRating } from '@/lib/data/types';
import { CLEANINGS, SIZES } from '@/lib/rules/spots';
import { SPOT_RADIUS } from '@/lib/ui/spots';
import { CLEANING_NOTES, CLEANING_WORDS, SIZE_WORDS } from '@/lib/ui/status';

function Choices<T extends string>({ legend, note, options, words, value, onChange, dot }: {
  legend: string; note?: string; options: T[]; words: Record<T, string>; value: T; onChange: (v: T) => void; dot?: Record<T, number>;
}) {
  return (
    <div role="group" aria-label={legend} className="flex flex-col gap-1.5">
      <p className="flex items-baseline justify-between gap-3 px-1"><span className="font-semibold">{legend}</span>{note && <span className="text-sm text-quiet">{note}</span>}</p>
      <div className="grid grid-cols-3 rounded-full border border-ink p-0.5">
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}
            className={`flex h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${o === value ? 'bg-ink text-ground' : ''}`}>
            {dot && <span aria-hidden="true" style={{ width: dot[o] * 1.4, height: dot[o] * 1.4 }} className="shrink-0 rounded-full bg-current" />}{words[o]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function RatingPicker({ value, onChange }: { value: TagRating; onChange: (r: TagRating) => void }) {
  return (
    <>
      <Choices legend="Size" options={SIZES} words={SIZE_WORDS} value={value.size} dot={SPOT_RADIUS} onChange={(size) => onChange({ ...value, size })} />
      <Choices legend="Cleaning" note={CLEANING_NOTES[value.cleaning]} options={CLEANINGS} words={CLEANING_WORDS} value={value.cleaning} onChange={(cleaning) => onChange({ ...value, cleaning })} />
    </>
  );
}
