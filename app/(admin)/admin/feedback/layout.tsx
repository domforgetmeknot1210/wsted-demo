import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Its own title, so a screen reader says which page opened.
export const metadata: Metadata = { title: 'Admin feedback' };

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
