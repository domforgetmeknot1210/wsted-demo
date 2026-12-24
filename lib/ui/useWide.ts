'use client';
import { useSyncExternalStore } from 'react';

const query = () => (typeof matchMedia === 'function' ? matchMedia('(min-width: 64rem)') : null);

/** True on a screen as wide as Tailwind's `lg`, where the admin map fills the window. */
export function useWide(): boolean {
  return useSyncExternalStore((changed) => {
    const q = query();
    q?.addEventListener('change', changed);
    return () => q?.removeEventListener('change', changed);
  }, () => query()?.matches ?? false, () => false);
}
