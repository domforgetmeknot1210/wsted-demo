import type { ReactNode } from 'react';
import { BottomNav } from '@/components/resident/BottomNav';

// Phone-width column shared by every resident screen. The bottom nav hides itself on the report flow.
export default function ResidentLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
      {children}
      <BottomNav />
    </div>
  );
}
