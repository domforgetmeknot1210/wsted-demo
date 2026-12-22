import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { SHOW_CREW } from '@/lib/ui/features';

// Parked while WSTED is about residents and admins. An old link lands on the map.
export default function ParkedLayout({ children }: { children: ReactNode }) {
  if (!SHOW_CREW) redirect('/r');
  return children;
}
