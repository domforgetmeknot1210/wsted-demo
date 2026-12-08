'use client';
import { useEffect, useRef, useState } from 'react';
import { TagMap } from '@/components/TagMap';
import type { Dropoff, Point, PublicTag } from '@/lib/data/types';
import { WILLIAMSBURG_VIEW } from '@/lib/geo/williamsburg';
import { projectToViewport } from './helpers';

type Props = {
  tags: PublicTag[];
  dropoffs: Dropoff[];
  now: string;
  /** The resident's own position, drawn as a dot. */
  user?: Point | null;
  /** A drop-off to ring, e.g. the one selected in the list. */
  selected?: Point | null;
  className?: string;
};

/**
 * The public map (TagMap) with the resident's dot and an optional selection ring laid over it.
 * TagMap does not expose its camera, so the view is fixed: an overlay takes the touches and the
 * markers are placed with the same centre and zoom. Nothing here receives a photo.
 */
export function StaticMap({ tags, dropoffs, now, user, selected, className = '' }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const first = setTimeout(read, 0);
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => { clearTimeout(first); ro.disconnect(); };
  }, []);

  const place = (p: Point) => {
    if (!size) return null;
    const { x, y } = projectToViewport(p, WILLIAMSBURG_VIEW.center, WILLIAMSBURG_VIEW.zoom, size.w, size.h);
    return x < 0 || y < 0 || x > size.w || y > size.h ? null : { left: x, top: y };
  };
  const me = user ? place(user) : null;
  const ring = selected ? place(selected) : null;

  return (
    <div ref={box} className={`relative overflow-hidden rounded-xl border border-rule ${className}`}>
      <TagMap tags={tags} dropoffs={dropoffs} now={now} className="absolute inset-0" />
      {/* Covers the map so touches scroll the page instead of dragging the fixed view. */}
      <div className="absolute inset-0 z-10" aria-hidden="true">
        {ring && <span className="absolute size-9 -translate-x-1/2 -translate-y-1/2 rounded-lg border-[3px] border-ink" style={ring} />}
        {me && <span className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-ground bg-blue shadow-[0_0_0_8px_rgba(0,34,255,0.15)]" style={me} />}
      </div>
    </div>
  );
}
