'use client';
import Link from 'next/link';
import type { AppNotification } from '@/lib/data/types';
import { alertCopy, alertHref, formatAge } from './helpers';
import { btnSecondary, focus } from './ui';

/**
 * In-app alert (C3). Reads notifications from the DataStore, so it works with web push off.
 * Shows the newest unread one; overdue uses the overdue colour plus the word "Overdue".
 */
export function AlertBanner({ alerts, nowMs, onRead }: { alerts: AppNotification[]; nowMs: number; onRead: (id: string) => void }) {
  const n = alerts[0];
  if (!n) return null;
  const { title, overdue } = alertCopy(n.type);
  const href = alertHref(n);
  const ago = formatAge((nowMs - Date.parse(n.at)) / 60_000);
  return (
    <section role="alert" aria-label="Alert" className={`flex flex-col gap-2 rounded-xl border bg-card p-4 ${overdue ? 'border-overdue' : 'border-ink'}`}>
      <span className={`label ${overdue ? 'text-overdue!' : ''}`}>{overdue ? 'Overdue' : 'Alert'} · {ago === 'just now' ? ago : `${ago} ago`}</span>
      <span className="text-base font-semibold">{title}</span>
      {alerts.length > 1 && <span className="text-xs text-quiet">{alerts.length - 1} more unread</span>}
      <div className="flex flex-wrap gap-2">
        {href && <Link href={href} className={`${btnSecondary} ${focus}`}>Open</Link>}
        <button type="button" className={btnSecondary} onClick={() => onRead(n.id)}>Mark read</button>
      </div>
    </section>
  );
}
