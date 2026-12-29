import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { SHOW_BUILDINGS } from '@/lib/ui/features';

export default function ReportLayout({ children }: { children: ReactNode }) {
  if (!SHOW_BUILDINGS) redirect('/admin');
  return children;
}
