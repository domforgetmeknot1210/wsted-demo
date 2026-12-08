'use client';
import type { Point } from '@/lib/data/types';
import { DEMO_LOCATION_LABEL, DEMO_LOCATION_NOTE, DEMO_MODE } from '@/lib/ui/demo';
import { FOCUS } from './ui';

/** Presenter control: pretend to be at `target` so on-site checks pass away from the neighborhood. Demo mode only. */
export function DemoLocation({ label = DEMO_LOCATION_LABEL, target, active, onUse, onClear }: {
  label?: string; target: Point; active: boolean; onUse: (p: Point) => void; onClear: () => void;
}) {
  if (!DEMO_MODE) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-quiet px-3 py-2">
      <span className="flex flex-col">
        <span className="label">Demo only</span>
        <span className="text-xs text-quiet">{DEMO_LOCATION_NOTE}</span>
      </span>
      {active ? (
        <button type="button" onClick={onClear} className={`h-11 shrink-0 rounded-lg border border-ink px-3 text-sm font-semibold ${FOCUS}`}>Use real location</button>
      ) : (
        <button type="button" onClick={() => onUse(target)} className={`h-11 shrink-0 rounded-lg border border-ink px-3 text-sm font-semibold ${FOCUS}`}>{label}</button>
      )}
    </div>
  );
}
