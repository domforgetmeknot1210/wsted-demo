'use client';
import type { Point } from '@/lib/data/types';
import { DEMO_OFFSET_M, demoPointNear } from './helpers';
import { DEMO_TOOLS, setDemoPoint } from './hooks';
import { btnSecondary } from './ui';

/** Demo only: puts the current point a few metres from the target so the 25 m checks pass on stage. */
export function DemoLocation({ target, active, label = 'this one' }: { target: Point | undefined; active: boolean; label?: string }) {
  if (!DEMO_TOOLS || !target) return null;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-ink p-3">
      <span className="label">Demo only</span>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnSecondary} onClick={() => setDemoPoint(demoPointNear(target))}>Use demo location</button>
        {active && <button type="button" className={btnSecondary} onClick={() => setDemoPoint(null)}>Use real GPS</button>}
      </div>
      <p className="text-xs text-quiet">
        {active ? `Pretending to stand ${DEMO_OFFSET_M} m from ${label}.` : `Places you ${DEMO_OFFSET_M} m from ${label}, so the on-site check passes.`}
      </p>
    </div>
  );
}
