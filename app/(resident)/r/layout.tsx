import type { ReactNode } from 'react';

// Phone-width column shared by every resident screen. No tabs: the map is home, and every other screen has a way back to it.
export default function ResidentLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">{children}</div>;
}
