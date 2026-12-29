import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { HANDOVER } from '@/lib/ui/features';

// 1.7, off until Dom turns it on. Search engines stay out, and a tap on a link here never says where it came from.
export const metadata: Metadata = { title: 'WSTED job sheet', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function JobLayout({ children }: { children: ReactNode }) {
  if (!HANDOVER) redirect('/r');
  return children;
}
