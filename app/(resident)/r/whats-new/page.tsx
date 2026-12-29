// What changed in each version, for residents. Reads CHANGELOG.md when the app is built, so the notes are written once.
import type { Metadata } from 'next';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Link from 'next/link';
import { BigTitle, CARD, CloseIcon, FOCUS, ROUND, TopBar } from '@/components/resident/ui';
import { releaseNotes } from '@/lib/releaseNotes';

export const metadata: Metadata = { title: 'What’s new' };

export default function WhatsNewPage() {
  const versions = releaseNotes(readFileSync(join(process.cwd(), 'CHANGELOG.md'), 'utf8'));
  return (
    <main className="flex min-h-dvh flex-1 flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <TopBar aside={<Link href="/r/about" aria-label="Back to About" className={`${ROUND} ${FOCUS}`}><CloseIcon /></Link>} />
      <div className="flex flex-1 flex-col gap-3.5 px-5 pt-4">
        <BigTitle>What’s new</BigTitle>
        {versions.map((v) => (
          <article key={v.version} className={`${CARD} flex flex-col gap-4 p-5`}>
            <header>
              <h2 className="text-[28px] font-bold leading-none tracking-tight">{v.version}</h2>
              {v.date && <p className="mt-1.5 text-sm text-quiet">{v.date}</p>}
              <p className="mt-2.5">{v.intro}</p>
            </header>
            {v.sections.map((s) => (
              <section key={s.title}>
                <h3 className="mb-1.5 text-[17px] font-bold tracking-tight">{s.title}</h3>
                <ul className="flex list-disc flex-col gap-1.5 pl-5 leading-snug marker:text-quiet">{s.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </section>
            ))}
          </article>
        ))}
      </div>
    </main>
  );
}
