import { RoleSwitcher } from '@/components/RoleSwitcher';

export default function OperatorHome() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xl font-bold tracking-[0.08em]">WSTED CREW</p>
          <p className="label">Contractor and volunteer</p>
        </div>
        <RoleSwitcher />
      </div>
      <p className="rounded-xl border border-rule bg-card p-5 text-quiet">Queue, alerts and cleanup screens arrive in Phase 2.</p>
    </main>
  );
}
