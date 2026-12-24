// Presentational pieces for the resident screens. Props in, markup out: no storage, no browser APIs.
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Dropoff, Point, PublicTag } from '@/lib/data/types';
import type { MyReport, NeighborhoodStats } from '@/lib/data/DataStore';
import { isTest } from '@/lib/rules/spots';
import { MARK_RADIUS, spotMark, type SpotMark } from '@/lib/ui/spots';
import { DROPOFF_STATUS_WORDS, tagDetails, tagStatusWord } from '@/lib/ui/status';
import {
  CODE_OF_CONDUCT, type CleanedBanner, bannerText, closedReasonText, duplicateSummary, formatAgo,
  formatDistance, formatDuration, hereLine, placeName,
} from './helpers';

// Shared button looks. Every one is at least 44 px tall.
export const BTN_PRIMARY = 'flex h-[58px] w-full items-center justify-center rounded-full bg-action px-5 text-lg font-semibold tracking-tight text-on-action shadow-[0_8px_22px_rgba(0,0,0,0.22)] disabled:opacity-40 disabled:shadow-none';
export const BTN_SECONDARY = 'flex h-[52px] w-full items-center justify-center rounded-full border border-ink bg-card px-5 text-base font-semibold tracking-tight text-ink disabled:opacity-40';
export const BTN_INK = BTN_PRIMARY;
/** A small round-ended control that floats over the map or a photo. */
export const PILL = 'frost flex h-11 shrink-0 items-center rounded-full px-[18px] text-[15px] font-semibold text-ink';
export const ROUND = 'frost flex size-12 shrink-0 items-center justify-center rounded-full text-ink';
export const CARD = 'rounded-[28px] bg-card shadow-[0_1px_2px_rgba(0,0,0,0.05),0_8px_28px_rgba(0,0,0,0.06)]';
export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

export function StatusBadge({ label, strong }: { label: string; strong?: boolean }) {
  // Words and a border, never colour alone.
  return <span className={`label shrink-0 rounded-md border px-2 py-1 ${strong ? 'border-ink text-ink!' : 'border-rule'}`}>{label}</span>;
}

/** A problem message in ink with an icon and the word "Problem", never colour alone and never orange (orange is overdue only). */
export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-2xl border border-ink bg-card px-3.5 py-3 text-sm text-ink">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="mt-px shrink-0"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></svg>
      <span><span className="font-semibold">Problem: </span>{children}</span>
    </p>
  );
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', viewBox: '0 0 24 24', 'aria-hidden': true } as const;
export const CloseIcon = () => <svg width="22" height="22" {...stroke}><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>;

/** The top of a main screen: the WSTED mark on the left, About on the right (or `aside`). */
export function TopBar({ aside, className = '' }: { aside?: ReactNode; className?: string }) {
  return (
    <header className={`relative z-10 flex items-center justify-between px-5 pt-[max(0.875rem,env(safe-area-inset-top))] ${className}`}>
      <span role="img" aria-label="WSTED" className="wsted-mark h-[46px] w-[48px]" />
      {aside ?? <Link href="/r/about" className={`${PILL} ${FOCUS}`}>About</Link>}
    </header>
  );
}

/** A large heading with an optional second line in grey. */
export function BigTitle({ children, second }: { children: ReactNode; second?: ReactNode }) {
  return <h1 className="display">{children}{second && <span className="block text-quiet"> {second}</span>}</h1>;
}

export interface BarItem { id: string; href: string; label: string; icon: (on: boolean) => ReactNode; badge?: number }

export const PIN_ICON = (on: boolean) => <><path d="M12 21.2C8.2 17.3 5 14 5 10a7 7 0 0 1 14 0c0 4-3.2 7.3-7 11.2z" /><circle cx="12" cy="10" r="2.3" className={on ? 'fill-card stroke-card' : ''} /></>;
export const FEEDBACK_ICON = <path d="M12 4c5 0 9 3.2 9 7.3s-4 7.3-9 7.3c-1 0-2-.1-2.9-.4L4.6 20l1-3.6C4 15.1 3 13.3 3 11.3 3 7.2 7 4 12 4z" />;

const NAV = [
  { id: 'map', href: '/r', label: 'Map', icon: PIN_ICON },
  { id: 'spots', href: '/r/reports', label: 'My spots', icon: (on: boolean) => <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><path d="M8.2 12.3l2.7 2.7 5-5.6" className={on ? 'fill-none stroke-card' : ''} /></> },
  { id: 'feedback', href: '/r/feedback', label: 'Feedback', icon: () => FEEDBACK_ICON },
] as const satisfies readonly BarItem[];
export type NavItem = (typeof NAV)[number]['id'];

/** The frosted bar itself, for residents here and for admins in AdminShell. */
export function Bar({ items, current, label, className = '' }: { items: readonly BarItem[]; current?: string; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={`frost grid auto-cols-fr grid-flow-col rounded-full p-[5px] ${className}`}>
      {items.map(({ id, href, label: name, icon, badge = 0 }) => {
        const on = id === current;
        return (
          <Link key={id} href={href} aria-current={on ? 'page' : undefined} className={`relative flex h-[58px] flex-col items-center justify-center gap-0.5 rounded-full text-xs/[14px] tracking-tight ${FOCUS} ${on ? 'bg-ink/10 font-bold text-ink' : 'font-medium text-[#4A4A4F]'}`}>
            <svg width="25" height="25" {...stroke} fill={on ? 'currentColor' : 'none'}>{icon(on)}</svg>
            {name}
            {badge > 0 && <span className="absolute left-1/2 top-1 ml-1.5 inline-flex h-[18px] min-w-[18px] justify-center rounded-full bg-ink px-1 text-[12px]/[18px] font-bold text-card"><span className="sr-only">, new: </span>{badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** The bar at the bottom of the three main screens. `children` sit just above it, such as Log waste. */
export function NavBar({ current, children }: { current: NavItem; children?: ReactNode }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-md flex-col gap-3 px-5 pb-[max(1.125rem,env(safe-area-inset-bottom))] *:pointer-events-auto">
      {children}
      <Bar items={NAV} current={current} label="Main" />
    </div>
  );
}
/** Room under a scrolling page, so its last line clears the bar. */
export const NAV_SPACE = 'pb-[calc(7rem+env(safe-area-inset-bottom))]';

/** A spot's mark for lists and the key, matching the one on the map (lib/ui/spots.ts). */
export function SpotIcon({ mark }: { mark: SpotMark | 'dropoff' }) {
  return (
    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center">
      {mark === 'cleaned' ? <span className="flex size-7 items-center justify-center rounded-full border-[1.5px] border-ink bg-brand text-ink"><span className="wb-mark h-[15px] w-[19px]" /></span>
        : mark === 'steer' ? <svg width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12" fill="#FFFFFF" stroke="currentColor" strokeWidth="2.8" /><path d="M14 8v7" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" /><circle cx="14" cy="19.5" r="1.7" fill="currentColor" /></svg>
        : mark === 'test' ? <span className="size-5 rounded-full border-2 border-dashed border-quiet" />
        : mark === 'dropoff' ? <span className="size-4 rounded border-[2.5px] border-ink bg-card" />
        : <span className="rounded-full bg-ink" style={{ width: MARK_RADIUS[mark] * 1.7, height: MARK_RADIUS[mark] * 1.7 }} />}
    </span>
  );
}

/** For the screens parked behind the crew switch. `aside` is the top-right slot. */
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
              className={`h-11 rounded-full border px-4 text-sm ${FOCUS} ${on ? 'border-ink bg-ink font-semibold text-card' : 'border-quiet bg-card text-ink'}`}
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
    <section role="alert" aria-labelledby="dup-title" className="flex flex-col gap-1 rounded-[28px] bg-ground p-[18px]">
      <h2 id="dup-title" className="text-[17px] font-semibold tracking-tight">Already reported nearby</h2>
      <p className="text-sm text-quiet">{duplicateSummary(point, dups, now)}</p>
      <div className="mt-2.5 flex gap-2.5">
        <button type="button" disabled={busy} onClick={onSame} className={`h-[46px] flex-1 rounded-full border border-ink bg-card px-2 text-[15px] font-semibold tracking-tight text-ink disabled:opacity-40 ${FOCUS}`}>Same one</button>
        <button type="button" disabled={busy} onClick={onDifferent} className={`h-[46px] flex-[1.3] rounded-full border border-ink bg-card px-2 text-[15px] font-semibold tracking-tight text-ink disabled:opacity-40 ${FOCUS}`}>It’s a different one</button>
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
        <li key={b.id} role="status" className="flex items-center justify-between gap-3 rounded-[28px] border-2 border-ink bg-card py-3 pl-[18px] pr-3">
          <p className="text-sm">{bannerText(b)}</p>
          <button type="button" onClick={() => onDismiss(b.id)} className={`h-11 shrink-0 rounded-full bg-ink px-[18px] text-sm font-semibold text-card ${FOCUS}`}>Got it</button>
        </li>
      ))}
    </ul>
  );
}

export function ReportRow({ report, now }: { report: MyReport; now: string }) {
  const { tag, minutesToClean } = report;
  const place = placeName(tag.point);
  const what = tagDetails(tag);
  const note = tag.test ? 'A test spot. It isn’t in the count.'
    : tag.status === 'cleaned' && minutesToClean !== null
    ? `Cleaned in ${formatDuration(minutesToClean)}`
    : tag.status === 'not_cleanable' ? closedReasonText(tag.closedReason)
    : tag.status === 'reported' ? 'An admin is taking a look before it goes on the map.'
    : tag.status === 'rejected' ? 'An admin looked at it and took it off the map.'
    : tag.stillThereAt ? `Still there when an admin checked, ${formatAgo(tag.stillThereAt, now)}.`
    : undefined;
  return (
    <li className="group flex gap-3 pl-4">
      <span className="pt-3.5"><SpotIcon mark={spotMark({ ...tag, steerClear: false, test: isTest(tag) })} /></span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 border-t border-rule py-3.5 pr-[18px] group-first:border-t-0">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[17px] font-semibold leading-snug tracking-tight">{place || 'Waste'}</span>
          <span className="shrink-0 text-sm text-quiet">{formatAgo(tag.createdAt, now)}</span>
        </div>
        <p className="text-sm text-quiet"><span className="font-semibold text-ink">{tagStatusWord(tag.status, 'resident')}</span>{what && <span>. {what}</span>}</p>
        {isTest(tag) && <p className="text-sm text-quiet">Test spot, not in the count.</p>}
        {note && <p className="text-sm text-quiet">{note}</p>}
        {tag.duplicateCount > 0 && <p className="text-sm text-quiet">{tag.duplicateCount} {tag.duplicateCount === 1 ? 'neighbor' : 'neighbors'} also confirmed this spot.</p>}
      </div>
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
