import type { Viewport } from 'next';
import type { ReactNode } from 'react';
import { TermsGate } from '@/components/resident/TermsGate';

export const viewport: Viewport = { themeColor: '#F4F4F6' };

// Phone-width column shared by every resident screen. Map, My spots and Feedback carry the bar at the bottom (NavBar).
// The intro page and its terms come first, once on each phone, whichever of these screens someone opens.
export default function ResidentLayout({ children }: { children: ReactNode }) {
  return <div className="resident mx-auto flex min-h-dvh w-full max-w-md flex-col"><TermsGate>{children}</TermsGate></div>;
}
