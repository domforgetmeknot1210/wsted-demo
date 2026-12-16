import { RoleSwitcher } from '@/components/RoleSwitcher';

export function CrewHeader({ role, zoneName, children }: { role?: string; zoneName?: string; children?: React.ReactNode }) {
  return (
    // Yellow brand band with the WSTED mark, like the resident and admin headers. Bleeds past the page padding.
    <header className="on-brand -mx-5 -mt-5 flex items-center justify-between gap-4 bg-brand px-5 pb-3 pt-5 text-on-brand">
      <div className="flex flex-col gap-1">
        <span className="flex items-center gap-3">
          <span role="img" aria-label="WSTED" className="wsted-mark h-9 w-[37px]" />
          <span className="font-mono text-base font-bold tracking-[0.08em]">WSTED CREW</span>
        </span>
        <span className="label">{[role, zoneName].filter(Boolean).join(' · ') || 'Contractor and volunteer'}</span>
        {children}
      </div>
      <RoleSwitcher />
    </header>
  );
}
