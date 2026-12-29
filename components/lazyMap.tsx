'use client';
import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/**
 * A map that loads after the words and buttons around it: the map library is the largest thing the app loads. If it
 * can't be fetched, only the map is missing and the rest of the screen still works.
 */
export function lazyMap<P extends object>(load: () => Promise<ComponentType<P>>) {
  return dynamic<P>(() => load().catch(() => NoMap), { ssr: false });
}

function NoMap() {
  return <p role="status" className="absolute inset-0 flex items-center justify-center bg-rule px-10 text-center text-sm text-quiet">The map couldn’t load. Check your signal, then open this page again.</p>;
}
