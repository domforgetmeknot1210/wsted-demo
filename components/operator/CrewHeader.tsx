import { RoleSwitcher } from '@/components/RoleSwitcher';

export function CrewHeader({ role, zoneName, children }: { role?: string; zoneName?: string; children?: React.ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-0.5">
        <span className="font-mono text-base font-bold tracking-[0.08em]">WSTED CREW</span>
        <span className="label">{[role, zoneName].filter(Boolean).join(' · ') || 'Contractor and volunteer'}</span>
        {children}
      </div>
      <RoleSwitcher />
    </header>
  );
}
