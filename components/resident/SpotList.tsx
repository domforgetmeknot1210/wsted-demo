'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Point, PublicTag } from '@/lib/data/types';
import { distanceM } from '@/lib/rules/geo';
import { isTest } from '@/lib/rules/spots';
import { spotMark } from '@/lib/ui/spots';
import { formatDistance, placeName, spotAbout, spotLines, spotTitle } from './helpers';
import { BTN_PRIMARY, FOCUS, SpotIcon } from './ui';

const PAGE = 20;

/**
 * The marks on the map as a list, for anyone using a keyboard or a screen reader: the map itself is one picture to
 * them. The nearest come first when the phone's place is known, otherwise the newest. Mount it to open it.
 */
export function SpotList({ tags, here, now, onPick, onClose }: { tags: PublicTag[]; here?: Point | null; now: string; onPick: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const rows = useMemo(() => tags
    .map((tag) => ({ tag, away: here ? distanceM(here, tag.point) : undefined }))
    .sort((a, b) => (a.away !== undefined && b.away !== undefined ? a.away - b.away : b.tag.createdAt.localeCompare(a.tag.createdAt))), [tags, here]);

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="list-title" className="mx-auto mb-[max(1.125rem,env(safe-area-inset-bottom))] mt-auto max-h-[80dvh] w-[min(25.5rem,calc(100vw-2.5rem))] overflow-y-auto rounded-[34px] bg-card p-6 text-ink backdrop:bg-ink/40">
      <h2 id="list-title" className="text-[28px] font-bold leading-none tracking-[-0.04em]">Spots on the map</h2>
      <p className="mt-2 text-sm text-quiet">{rows.length === 0 ? 'Nothing on the map right now.' : `${rows.length} in all, ${here ? 'nearest' : 'newest'} first. Pick one to see it on the map.`}</p>
      <ul aria-labelledby="list-title" className="my-3 flex flex-col">
        {rows.slice(0, shown).map(({ tag, away }) => {
          const { title, line } = spotLines(tag, now);
          return (
            <li key={tag.id} className="border-t border-rule first:border-t-0">
              <button type="button" onClick={() => { onPick(tag.id); dialog.current?.close(); }} className={`flex min-h-11 w-full items-center gap-3.5 rounded-lg py-3 text-left ${FOCUS}`}>
                <SpotIcon mark={spotMark({ ...tag, test: isTest(tag) })} />
                <span>
                  <b className="block font-semibold">{[spotTitle(tag), placeName(tag.point), away !== undefined && `${formatDistance(away)} away`].filter(Boolean).join(', ')}</b>
                  <span className="block text-sm text-quiet">{[spotAbout(tag), title !== spotTitle(tag) && title, line].filter(Boolean).map((s) => `${String(s).replace(/\.$/, '')}.`).join(' ')}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className={`mb-3 h-11 w-full rounded-full border border-ink text-sm font-semibold ${FOCUS}`}>Show more</button>}
      <button type="button" onClick={() => dialog.current?.close()} className={`${BTN_PRIMARY} ${FOCUS}`}>Back to the map</button>
    </dialog>
  );
}
