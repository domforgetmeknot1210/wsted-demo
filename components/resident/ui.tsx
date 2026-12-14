// Presentational pieces for the resident screens. Props in, markup out: no storage, no browser APIs.
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Dropoff, Point, PublicTag } from '@/lib/data/types';
import type { MyReport, NeighborhoodStats } from '@/lib/data/DataStore';
import { DROPOFF_STATUS_WORDS, tagDetails, tagStatusWord } from '@/lib/ui/status';
import {
  CODE_OF_CONDUCT, type CleanedBanner, bannerText, closedReasonText, duplicateSummary, formatAgo,
  formatDistance, formatDuration, hereLine,
} from './helpers';

// Shared button looks. Every one is at least 44 px tall.
export const BTN_PRIMARY = 'flex h-[52px] w-full items-center justify-center rounded-[10px] border-2 border-action-edge bg-action px-4 text-base font-semibold text-on-action disabled:opacity-40';
export const BTN_SECONDARY = 'flex h-12 w-full items-center justify-center rounded-[10px] border border-ink bg-card px-4 text-[15px] font-semibold text-ink disabled:opacity-40';
export const BTN_INK = 'flex h-[52px] w-full items-center justify-center rounded-[10px] bg-ink px-4 text-base font-semibold text-ground disabled:opacity-40';
export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

export function StatusBadge({ label, strong }: { label: string; strong?: boolean }) {
  // Words and a border, never colour alone.
  return <span className={`label shrink-0 rounded-md border px-2 py-1 ${strong ? 'border-ink text-ink!' : 'border-rule'}`}>{label}</span>;
}

/** A problem message in ink with an icon and the word "Problem", never colour alone and never orange (orange is overdue only). */
export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg border border-ink bg-card px-3 py-2.5 text-sm text-ink">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="mt-px shrink-0"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></svg>
      <span><span className="font-semibold">Problem: </span>{children}</span>
    </p>
  );
}

/** `aside` is the top-right slot; sub-pages put the demo RoleSwitcher there, as /r home does. */
export function PageHeader({ title, sub, back = '/r', aside }: { title: string; sub?: string; back?: string | null; aside?: ReactNode }) {
  return (
    <header className="flex items-center gap-3 px-5 py-4">
      {back && (
        <Link href={back} aria-label="Back to map" className={`flex size-11 shrink-0 items-center justify-center rounded-full border border-rule text-ink ${FOCUS}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        </Link>
      )}
      <div className="flex flex-col">
        <h1 className="text-lg font-semibold">{title}</h1>
        {sub && <span className="label">{sub}</span>}
      </div>
      {aside && <div className="ml-auto">{aside}</div>}
    </header>
  );
}

// ---------- bottom nav ----------

const NAV = [
  { href: '/r', label: 'Map' },
  { href: '/r/report', label: 'Report' },
  { href: '/r/reports', label: 'My reports' },
  { href: '/r/profile', label: 'Profile' },
];

export function BottomNavView({ pathname }: { pathname: string }) {
  const active = (href: string) => (href === '/r' ? pathname === '/r' || pathname.startsWith('/r/dropoffs') : pathname === href);
  return (
    <nav aria-label="Resident" className="sticky bottom-0 mt-auto grid h-16 grid-cols-4 border-t border-rule bg-ground">
      {NAV.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={active(n.href) ? 'page' : undefined}
          className={`flex min-h-11 flex-col items-center justify-center gap-1 text-xs ${FOCUS} ${active(n.href) ? 'font-bold text-accent-text' : 'text-quiet'}`}
        >
          {/* The active tab sits on a yellow pill and turns bold, so it never rests on colour alone. */}
          <span className={`rounded-full px-3 py-0.5 ${active(n.href) ? 'bg-nav-active' : ''}`}>{n.label}</span>
        </Link>
      ))}
    </nav>
  );
}

// ---------- R2: chips ----------

export function ChipGroup<T extends string>({ legend, options, value, onChange }: {
  legend: string; options: { value: T; label: string }[]; value: T | undefined; onChange: (v: T | undefined) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="label mb-2">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? undefined : o.value)}
              className={`h-11 rounded-full border px-4 text-sm ${FOCUS} ${on ? 'border-ink bg-ink font-semibold text-ground' : 'border-rule bg-card text-ink'}`}
            >
              {on && <span aria-hidden="true">✓ </span>}{o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

// ---------- R3: duplicate card ----------

export function DuplicateCard({ point, dups, now, busy, onSame, onDifferent }: {
  point: Point; dups: PublicTag[]; now: string; busy?: boolean; onSame: () => void; onDifferent: () => void;
}) {
  return (
    <section role="alert" aria-labelledby="dup-title" className="flex flex-col gap-2.5 rounded-xl border border-ink bg-card px-4 py-3.5">
      <h2 id="dup-title" className="text-[15px] font-semibold">Already reported nearby</h2>
      <p className="text-sm leading-snug">{duplicateSummary(point, dups, now)}</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={onSame} className={`h-11 flex-1 rounded-[10px] border-2 border-action-edge bg-action text-sm font-semibold text-on-action disabled:opacity-40 ${FOCUS}`}>Same one</button>
        <button type="button" disabled={busy} onClick={onDifferent} className={`h-11 flex-1 rounded-[10px] border border-ink bg-card text-sm font-semibold text-ink disabled:opacity-40 ${FOCUS}`}>It’s a different one</button>
      </div>
    </section>
  );
}

// ---------- R7: counter ----------

export function CounterStrip({ stats }: { stats: NeighborhoodStats | null }) {
  const cells: [string, string][] = [
    [stats ? stats.cleaned.toLocaleString('en-US') : '–', 'spots cleaned'],
    [stats ? stats.cleanedByNeighbors.toLocaleString('en-US') : '–', 'by neighbors'],
    [stats ? stats.bagsDroppedOff.toLocaleString('en-US') : '–', 'bags dropped off'],
  ];
  return (
    <section aria-labelledby="week-title" className="flex flex-col gap-2.5">
      <h2 id="week-title" className="label">This week in Williamsburg</h2>
      <dl className="grid grid-cols-3 gap-2">
        {cells.map(([n, label]) => (
          <div key={label} className="flex flex-col-reverse gap-0.5">
            <dt className="text-xs text-quiet">{label}</dt>
            <dd className="font-mono text-2xl font-bold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ---------- R5: reports ----------

export function CleanedBanners({ items, onDismiss }: { items: CleanedBanner[]; onDismiss: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-col gap-2" aria-label="Updates">
      {items.map((b) => (
        <li key={b.id} role="status" className="flex items-center justify-between gap-3 rounded-xl border border-ink bg-wash px-4 py-3">
          <p className="text-sm">{bannerText(b)}</p>
          <button type="button" onClick={() => onDismiss(b.id)} className={`h-11 shrink-0 rounded-lg border border-ink bg-card px-3 text-sm font-semibold ${FOCUS}`}>Got it</button>
        </li>
      ))}
    </ul>
  );
}

export function ReportRow({ report, now }: { report: MyReport; now: string }) {
  const { tag, minutesToClean } = report;
  const what = tagDetails(tag);
  const note = tag.status === 'cleaned' && minutesToClean !== null
    ? `Cleaned in ${formatDuration(minutesToClean)}`
    : tag.status === 'not_cleanable' ? closedReasonText(tag.closedReason)
    : tag.status === 'reported' ? 'A moderator is taking a look before it goes on the map.'
    : tag.status === 'rejected' ? 'This one didn’t make it onto the map.'
    : undefined;
  return (
    <li className="flex flex-col gap-1.5 rounded-xl border border-rule bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <span className="text-[15px] font-semibold">{what || 'Waste report'}</span>
        <StatusBadge label={tagStatusWord(tag.status, 'resident')} strong={tag.status === 'cleaned'} />
      </div>
      <span className="label">Reported {formatAgo(tag.createdAt, now)}</span>
      {note && <p className="text-sm text-ink">{note}</p>}
      {tag.duplicateCount > 0 && <p className="text-xs text-quiet">{tag.duplicateCount} {tag.duplicateCount === 1 ? 'neighbor' : 'neighbors'} also confirmed this spot.</p>}
    </li>
  );
}

// ---------- R6: drop-offs ----------

export function DropoffRow({ dropoff, distanceM, selected, onSelect }: { dropoff: Dropoff; distanceM?: number; selected: boolean; onSelect: () => void }) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 py-2 text-left ${FOCUS} ${selected ? 'border-ink bg-card' : 'border-rule'}`}
      >
        <span className="flex flex-col">
          <span className="text-[15px] font-semibold">{dropoff.name}</span>
          <span className="label">{distanceM === undefined ? 'Distance unknown' : formatDistance(distanceM)}</span>
        </span>
        <StatusBadge label={DROPOFF_STATUS_WORDS[dropoff.status]} strong={dropoff.status === 'available'} />
      </button>
    </li>
  );
}

export function DropoffCard({ dropoff, distanceM, now, children }: { dropoff: Dropoff; distanceM?: number; now: string; children?: ReactNode }) {
  return (
    <section aria-label="Selected drop-off" className="flex flex-col gap-3 rounded-xl border border-rule bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-[17px] font-semibold">{dropoff.name}</h2>
          <span className="text-[13px] text-quiet">{hereLine(distanceM)}</span>
        </div>
        <StatusBadge label={DROPOFF_STATUS_WORDS[dropoff.status]} strong />
      </div>
      <div className="flex flex-col gap-0.5 border-t border-rule pt-3">
        <span className="label">Last emptied</span>
        <span className="text-xl font-bold">{dropoff.lastServicedAt ? formatAgo(dropoff.lastServicedAt, now) : 'Not yet'}</span>
      </div>
      {children}
    </section>
  );
}

// ---------- R8: volunteering ----------

export function ConductCard({ accepted, onToggleAccept, onConfirm, busy }: { accepted: boolean; onToggleAccept: (v: boolean) => void; onConfirm: () => void; busy?: boolean }) {
  return (
    <section aria-labelledby="coc-title" className="flex flex-col gap-3 rounded-xl border border-rule bg-card p-4">
      <h2 id="coc-title" className="text-[15px] font-semibold">Code of conduct</h2>
      <ul className="list-disc space-y-1.5 pl-5 text-sm leading-snug">
        {CODE_OF_CONDUCT.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" checked={accepted} onChange={(e) => onToggleAccept(e.target.checked)} className="size-6 accent-ink" />
        I’ve read this and I agree.
      </label>
      <button type="button" disabled={!accepted || busy} onClick={onConfirm} className={`${BTN_PRIMARY} ${FOCUS}`}>Become a volunteer</button>
    </section>
  );
}
