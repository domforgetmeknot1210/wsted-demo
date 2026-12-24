import type { ReactNode } from 'react';
import { FOCUS } from './ui';

/** A link to another site, opened beside the app so nobody loses their place. */
export function Out({ href, className = '', children }: { href: string; className?: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener" className={`underline underline-offset-4 ${FOCUS} ${className}`}>{children}</a>;
}
