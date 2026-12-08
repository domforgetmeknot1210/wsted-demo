import Link from 'next/link';
import { RoleSwitcher } from '@/components/RoleSwitcher';

const VIEWS = [
  { href: '/r', name: 'Resident', line: 'Report waste, see the map, use drop-offs' },
  { href: '/op', name: 'Contractor and volunteer', line: 'Queue, alerts, verify cleanups' },
  { href: '/admin', name: 'Admin', line: 'Live map, dispatch, heat maps' },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-8 p-6 md:p-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-2xl font-bold tracking-[0.08em]">WSTED</p>
          <p className="label">Pet waste demo · Williamsburg, Brooklyn</p>
        </div>
        <RoleSwitcher />
      </div>
      <p className="max-w-xl text-lg">Neighbors report dog waste, crews and volunteers clean it up with proof, and ops see the whole neighborhood at once. Start in Admin and press Reset demo.</p>
      <nav className="grid gap-3">
        {VIEWS.map((v) => (
          <Link key={v.href} href={v.href} className="flex min-h-11 items-center justify-between rounded-xl border border-rule bg-card px-5 py-4 hover:border-ink">
            <span className="flex flex-col"><span className="font-semibold">{v.name}</span><span className="text-sm text-quiet">{v.line}</span></span>
            <span className="label">{v.href}</span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
