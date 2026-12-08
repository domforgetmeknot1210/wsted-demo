'use client';
import type { Point } from '@/lib/data/types';
import { DEMO_LOCATION_LABEL, DEMO_LOCATION_NOTE, DEMO_MODE, DEMO_OFFSET_M, demoPointNear } from '@/lib/ui/demo';
import { setDemoPoint } from './hooks';
import { btnSecondary } from './ui';

/** Demo only: puts the current point a few metres from the target so the 25 m checks pass on stage. */
export function DemoLocation({ target, active, label = 'this one' }: { target: Point | undefined; active: boolean; label?: string }) {
  if (!DEMO_MODE || !target) return null;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-ink p-3">
      <span className="label">Demo only</span>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnSecondary} onClick={() => setDemoPoint(demoPointNear(target))}>{DEMO_LOCATION_LABEL}</button>
        {active && <button type="button" className={btnSecondary} onClick={() => setDemoPoint(null)}>Use real GPS</button>}
      </div>
      <p className="text-xs text-quiet">
        {DEMO_LOCATION_NOTE} {active ? `Standing ${DEMO_OFFSET_M} m from ${label}.` : `Places you ${DEMO_OFFSET_M} m from ${label}, so the on-site check passes.`}
      </p>
    </div>
  );
}
