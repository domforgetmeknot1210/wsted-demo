import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { SHOW_CREW } from '@/lib/ui/features';

// Parked while WSTED is about residents and admins. An old link lands on the admin lists.
export default function ParkedLayout({ children }: { children: ReactNode }) {
  if (!SHOW_CREW) redirect('/admin');
  return children;
}
