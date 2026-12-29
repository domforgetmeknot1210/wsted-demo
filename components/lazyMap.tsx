'use client';
import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/**
 * A map that loads after the words and buttons around it: the map library is the largest thing the app loads. The
 * download starts with the page, so the map is not held up either. If it can't be fetched, only the map is missing and
 * the rest of the screen still works.
 */
export function lazyMap<P extends object>(load: () => Promise<ComponentType<P>>) {
  const early = typeof window === 'undefined' ? null : load().catch(() => null);
  return dynamic<P>(async () => (await early) ?? load().catch(() => NoMap), { ssr: false });
}

function NoMap() {
  return <p role="status" className="absolute inset-0 flex items-center justify-center bg-rule px-10 text-center text-sm text-quiet">The map couldn’t load. Check your signal, then open this page again.</p>;
}
