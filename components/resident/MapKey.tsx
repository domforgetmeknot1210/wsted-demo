'use client';
import { useEffect, useRef } from 'react';
import type { SpotMark } from '@/lib/ui/spots';
import { BTN_PRIMARY, FOCUS, SpotIcon } from './ui';

const MARKS: { mark: SpotMark | 'dropoff'; name: string; says: string }[] = [
  { mark: 'waste-medium', name: 'Waste', says: 'A bigger dot is a bigger spot.' },
  { mark: 'steer', name: 'Steer clear', says: 'Hard to clean, so watch out.' },
  { mark: 'cleaned', name: 'Cleaned', says: 'Our team has cleaned it.' },
  { mark: 'dropoff', name: 'Drop-off', says: 'At a dog park.' },
];

/** What the marks mean. Opened from the ? on the map; mount it to open it. */
export function MapKey({ tests, onClose }: { tests: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  const rows = tests ? [...MARKS, { mark: 'test' as const, name: 'Test spot', says: 'Not real waste, and not in the count.' }] : MARKS;
  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="key-title" className="mx-auto mb-[max(1.125rem,env(safe-area-inset-bottom))] mt-auto w-[min(25.5rem,calc(100vw-2.5rem))] rounded-[34px] bg-card p-6 text-ink backdrop:bg-ink/40">
      <h2 id="key-title" className="text-[28px] font-bold leading-none tracking-[-0.04em]">What the marks mean</h2>
      <ul aria-label="What the marks mean" className="my-4 flex flex-col">
        {rows.map((r) => (
          <li key={r.mark} className="flex items-center gap-3.5 border-t border-rule py-3 first:border-t-0">
            <SpotIcon mark={r.mark} />
            <span><b className="block font-semibold">{r.name}</b><span className="text-sm text-quiet">{r.says}</span></span>
          </li>
        ))}
      </ul>
      <p className="mb-5 text-sm text-quiet">Nearby means within a 5-minute walk of you.</p>
      <button type="button" onClick={() => dialog.current?.close()} className={`${BTN_PRIMARY} ${FOCUS}`}>Got it</button>
    </dialog>
  );
}
