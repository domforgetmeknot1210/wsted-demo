import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { HANDOVER } from '@/lib/ui/features';

export default function HandoverLayout({ children }: { children: ReactNode }) {
  if (!HANDOVER) redirect('/admin');
  return children;
}
