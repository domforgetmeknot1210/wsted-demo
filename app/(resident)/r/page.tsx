import { RoleSwitcher } from '@/components/RoleSwitcher';

export default function ResidentHome() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-4 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xl font-bold tracking-[0.08em]">WSTED</p>
          <p className="label">Williamsburg · Brooklyn</p>
        </div>
        <RoleSwitcher />
      </div>
      <p className="rounded-xl border border-rule bg-card p-5 text-quiet">Resident screens (report, map, drop-offs) arrive in Phase 2.</p>
    </main>
  );
}
