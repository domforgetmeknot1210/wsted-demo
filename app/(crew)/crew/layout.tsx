import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { CREW_MODE } from '@/lib/ui/features';

// 1.3, off until Dom turns it on. The older crew screens under /op stay parked.
export default function CrewLayout({ children }: { children: ReactNode }) {
  if (!CREW_MODE) redirect('/r');
  return <div className="sunlit">{children}</div>;
}
