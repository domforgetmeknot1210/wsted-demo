'use client';
import Link from 'next/link';
import { formatAge, type BannerAlert } from './helpers';
import { btnSecondary } from './ui';

/**
 * In-app alert (C3 for contractors, V3 for volunteers). It draws what the DataStore and its change events give it,
 * so it works with web push off. Shows the newest one; overdue uses the overdue colour plus the word "Overdue".
 */
export function AlertBanner({ alerts, nowMs, onRead, readLabel = 'Mark read' }: { alerts: BannerAlert[]; nowMs: number; onRead: (id: string) => void; readLabel?: string }) {
  const n = alerts[0];
  if (!n) return null;
  const ago = formatAge((nowMs - Date.parse(n.at)) / 60_000);
  return (
    <section role="alert" aria-label="Alert" className={`flex flex-col gap-2 rounded-xl border bg-card p-4 ${n.overdue ? 'border-overdue' : 'border-ink'}`}>
      <span className={`label ${n.overdue ? 'text-overdue!' : ''}`}>{n.overdue ? 'Overdue' : 'Alert'} · {ago === 'just now' ? ago : `${ago} ago`}</span>
      <span className="text-base font-semibold">{n.title}</span>
      {alerts.length > 1 && <span className="text-xs text-quiet">{alerts.length - 1} more unread</span>}
      <div className="flex flex-wrap gap-2">
        {n.href && <Link href={n.href} className={btnSecondary}>Open</Link>}
        <button type="button" className={btnSecondary} onClick={() => onRead(n.id)}>{readLabel}</button>
      </div>
    </section>
  );
}
