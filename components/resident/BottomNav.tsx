'use client';
import { usePathname } from 'next/navigation';
import { BottomNavView } from './ui';

/** Bottom navigation for every resident screen except the report flow, which has its own back button. */
export function BottomNav() {
  const pathname = usePathname() ?? '/r';
  if (pathname.startsWith('/r/report') && !pathname.startsWith('/r/reports')) return null;
  return <BottomNavView pathname={pathname} />;
}
