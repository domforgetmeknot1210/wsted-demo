import type { ReactNode } from 'react';
import { TermsGate } from '@/components/resident/TermsGate';

// Phone-width column shared by every resident screen. No tabs: the map is home, and every other screen has a way back to it.
// The intro page and its terms come first, once on each phone, whichever of these screens someone opens.
export default function ResidentLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col"><TermsGate>{children}</TermsGate></div>;
}
