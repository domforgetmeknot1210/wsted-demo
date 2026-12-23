import type { Metadata, Viewport } from 'next';
import Link from 'next/link';

// The opening screen: the installed app starts here (app/manifest.ts, start_url). Enter goes straight to the resident map.
// Links to a page inside the app (/r/report, /admin) never pass through it.
export const metadata: Metadata = { title: 'WSTED' };
export const viewport: Viewport = { themeColor: '#000000' };

export default function OpeningScreen() {
  return (
    <main className="fixed inset-0 flex flex-col overflow-y-auto bg-ink px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] text-card">
      <div className="flex min-h-0 flex-1 items-center justify-center py-6">
        <h1 className="flex max-h-full justify-center">
          <span role="img" aria-label="WSTED, pet waste disposal by WB" className="wsted-mark wsted-mark-large aspect-[1040/998] w-[min(67vw,300px)]" />
        </h1>
      </div>
      <Link
        href="/r"
        className="mx-auto flex h-[60px] w-full max-w-sm shrink-0 items-center justify-center rounded-[10px] bg-card text-lg font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-card"
      >
        Enter
      </Link>
    </main>
  );
}
