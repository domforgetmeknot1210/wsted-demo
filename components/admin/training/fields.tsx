'use client';
// Small pieces the training photo forms share.
import { useEffect, useState } from 'react';
import { FOCUS } from '@/components/resident/ui';
import type { DataStore } from '@/lib/data/DataStore';
import type { TrainingAnswer, TrainingShot } from '@/lib/data/types';
import { CLEANINGS, SIZES } from '@/lib/rules/spots';
import { CLEANING_NOTES, CLEANING_WORDS, SIZE_WORDS } from '@/lib/ui/status';

export const PREVIEW_ERROR = { not_implemented: 'Previews don’t change training photos. Use the live app.' };
export const INPUT = 'h-12 w-full rounded-2xl border border-quiet bg-card px-3.5 tabular-nums';

/** One choice from a few. Nothing is picked to begin with, so a rating is always someone's own. */
export function Choice<T extends string>({ legend, options, value, onChange }: { legend: string; options: [T, string][]; value: T | undefined; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={legend} className="flex flex-col gap-2">
      <span className="text-sm font-semibold">{legend}</span>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, label]) => (
          <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}
            className={`h-11 rounded-full px-4 text-sm font-semibold ${FOCUS} ${v === value ? 'bg-ink text-card' : 'bg-[#E6E6EA]'}`}>{label}</button>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-2.5 text-[15px] font-semibold">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-5 accent-ink" />{label}
    </label>
  );
}

export function Initials({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-2 text-sm font-semibold">Your initials
      <input value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} maxLength={4} autoComplete="off" autoCapitalize="characters" className={`${INPUT} font-normal`} />
    </label>
  );
}

export function AnswerFields({ value, onChange }: { value: Partial<TrainingAnswer>; onChange: (v: Partial<TrainingAnswer>) => void }) {
  return (
    <>
      <Choice legend="Size" value={value.size} onChange={(size) => onChange({ ...value, size })}
        options={[...SIZES.map((s) => [s, SIZE_WORDS[s]] as [typeof s, string]), ['unsure', 'Not sure']]} />
      <Choice legend="Cleaning" value={value.cleaning} onChange={(cleaning) => onChange({ ...value, cleaning })}
        options={[...CLEANINGS.map((c) => [c, CLEANING_WORDS[c]] as [typeof c, string]), ['unsure', 'Not sure']]} />
      {value.cleaning && value.cleaning !== 'unsure' && <p className="-mt-2 text-sm text-quiet">{CLEANING_NOTES[value.cleaning]}</p>}
    </>
  );
}

export const answerWords = (a: TrainingAnswer) =>
  `${a.size === 'unsure' ? 'Size not sure' : SIZE_WORDS[a.size]}, ${a.cleaning === 'unsure' ? 'cleaning not sure' : `${CLEANING_WORDS[a.cleaning].toLowerCase()} to clean`}`;

const SHOT_WORDS: Record<TrainingShot, string> = { plain: 'Plain photo', marker: 'Photo with the size marker' };

/** A photo that is still on this phone. */
export function LocalPhoto({ blob, alt }: { blob: Blob; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const made = URL.createObjectURL(blob);
    const t = setTimeout(() => setUrl(made), 0);
    return () => { clearTimeout(t); URL.revokeObjectURL(made); };
  }, [blob]);
  // eslint-disable-next-line @next/next/no-img-element -- a blob: object URL, not an optimisable asset
  return url ? <img src={url} alt={alt} className="max-h-[60dvh] w-full rounded-[20px] bg-rule object-contain" /> : <div className="h-48 rounded-[20px] bg-rule" />;
}

export function SavedPhotos({ store, id }: { store: DataStore; id: string }) {
  const [photos, setPhotos] = useState<{ shot: TrainingShot; blob: Blob }[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    store.getTrainingPhotos(id).then((ps) => { if (alive) setPhotos(ps.flatMap((p) => (p.blob ? [{ shot: p.shot, blob: p.blob }] : []))); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [store, id]);
  if (failed) return <p role="alert" className="text-sm">Problem: the photos didn’t load. Close this and try again.</p>;
  if (!photos) return <div className="flex h-48 items-center justify-center rounded-[20px] bg-rule text-sm text-quiet">Loading photos…</div>;
  return <>{photos.map((p) => <LocalPhoto key={p.shot} blob={p.blob} alt={SHOT_WORDS[p.shot]} />)}</>;
}
