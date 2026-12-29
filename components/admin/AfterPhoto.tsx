'use client';
// The photo of the clean spot, taken before pressing Cleaned up. It stays on this phone until then.
import { useCallback, useEffect, useRef, useState } from 'react';
import { PhotoButton } from '@/components/resident/PhotoButton';
import { FOCUS, PILL } from '@/components/resident/ui';
import type { Point } from '@/lib/data/types';
import { hereNow } from '@/lib/ui/hereNow';

export interface AfterShot { tagId: string; file: File; url: string; here: Promise<Point | undefined> }

/** One photo at a time. Taking another, for the same spot or a different one, replaces it. */
export function useAfterPhoto() {
  const [shot, setShot] = useState<AfterShot | null>(null);
  const url = useRef<string | null>(null);
  const forget = useCallback(() => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setShot(null);
  }, []);
  /** The place is where the phone is now, not where it is when Cleaned up is pressed. */
  const take = useCallback((tagId: string, file: File) => {
    forget();
    url.current = URL.createObjectURL(file);
    setShot({ tagId, file, url: url.current, here: hereNow() });
  }, [forget]);
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  return { shot, take, forget };
}

export function AfterPhoto({ shot, onTake, wanted }: { shot: AfterShot | null; onTake: (f: File) => void; wanted: boolean }) {
  if (shot) {
    return (
      <div className="relative mt-3 h-[190px] overflow-hidden rounded-[20px] bg-rule">
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
        <img src={shot.url} alt="Your after photo" className="size-full object-cover" />
        <PhotoButton className={`${PILL} absolute! right-2.5 top-2.5`} onPhoto={onTake}>Retake</PhotoButton>
        <span className="frost absolute bottom-2.5 left-2.5 rounded-full px-3 py-1 text-xs font-semibold">Saved when you press Cleaned up</span>
      </div>
    );
  }
  return (
    <>
      <PhotoButton className={`mt-3 flex h-11 w-full items-center justify-center rounded-full border border-ink bg-card text-[15px] font-semibold tracking-tight ${FOCUS}`} onPhoto={onTake}>Take after photo</PhotoButton>
      {wanted && <p className="mt-1.5 text-center text-xs text-quiet">Without one, the building’s report says there is no after photo.</p>}
    </>
  );
}
