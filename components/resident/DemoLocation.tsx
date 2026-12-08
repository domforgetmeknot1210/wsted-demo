'use client';
import type { Point } from '@/lib/data/types';
import { DEMO_ENABLED } from './helpers';
import { FOCUS } from './ui';

/** Presenter control: pretend to be at a point in Williamsburg so on-site checks pass away from the neighborhood. */
export function DemoLocation({ label, target, active, onUse, onClear }: {
  label: string; target: Point; active: boolean; onUse: (p: Point) => void; onClear: () => void;
}) {
  if (!DEMO_ENABLED) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-quiet px-3 py-2">
      <span className="label">Demo only</span>
      {active ? (
        <button type="button" onClick={onClear} className={`h-11 rounded-lg border border-ink px-3 text-sm font-semibold ${FOCUS}`}>Use real location</button>
      ) : (
        <button type="button" onClick={() => onUse(target)} className={`h-11 rounded-lg border border-ink px-3 text-sm font-semibold ${FOCUS}`}>{label}</button>
      )}
    </div>
  );
}
