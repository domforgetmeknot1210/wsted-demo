'use client';
// What the photo check saw, above the ratings. It never rejects a spot, and it says so when it can't tell.
import { useEffect, useState } from 'react';
import { CARD } from '@/components/resident/ui';
import { checkHeadline, privateParts, type PhotoCheck } from '@/lib/rules/photoCheck';

/** `check`: undefined while it is still looking, null when there is no answer. */
export function PhotoCheckCard({ check, tagId }: { check: PhotoCheck | null | undefined; tagId: string }) {
  const parts = check ? privateParts(check) : '';
  return (
    <section aria-label="Photo check" aria-live="polite" className={`${CARD} flex flex-col gap-0.5 px-[18px] py-3 text-sm`}>
      <h2 className="text-[17px] font-semibold leading-snug tracking-tight">
        {check === undefined ? 'Checking the photo…' : check ? `Photo check: ${checkHeadline(check)}` : 'No photo check'}
      </h2>
      {check === undefined && <p className="text-quiet">You can rate it yourself without waiting.</p>}
      {check === null && <p className="text-quiet">Rate this one yourself.</p>}
      {check?.why && <p className="text-quiet">{check.why}</p>}
      {check && check.waste !== 'yes' && <p className="font-semibold">Look for yourself. The check never rejects a spot.</p>}
      {parts && <p className="font-semibold"><span aria-hidden="true">! </span>There’s {parts} in this photo. Don’t share it.</p>}
      <SampleCredit key={tagId} tagId={tagId} />
    </section>
  );
}

/** Who took a sample photo. Real reports have none. */
function SampleCredit({ tagId }: { tagId: string }) {
  const [credit, setCredit] = useState('');
  useEffect(() => {
    let alive = true;
    import('@/lib/seed/photoSamples').then((m) => { if (alive) setCredit(m.sampleCredit(tagId)); }).catch(() => {});
    return () => { alive = false; };
  }, [tagId]);
  return credit ? <p className="mt-0.5 text-xs text-quiet">{credit}</p> : null;
}
