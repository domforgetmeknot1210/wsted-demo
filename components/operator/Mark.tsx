import type { DropoffStatus } from '@/lib/data/types';
import type { MarkKind } from './helpers';

/** Tag mark: black new, yellow aging with an ink edge, orange ring for overdue (shape differs, not just colour). Decorative: the row says it in words. */
export function TagMark({ kind }: { kind: MarkKind }) {
  const base = 'inline-block h-3.5 w-3.5 shrink-0 rounded-full';
  if (kind === 'overdue') return <span aria-hidden className={`${base} border-[3px] border-overdue bg-card`} />;
  if (kind === 'aging') return <span aria-hidden className={`${base} border-2 border-ink bg-mark-aging`} />;
  return <span aria-hidden className={`${base} bg-ink`} />;
}

/** Drop-off mark: a square, filled when full. */
export function DropoffMark({ status }: { status: DropoffStatus }) {
  return <span aria-hidden className={`inline-block h-3.5 w-3.5 shrink-0 rounded-[3px] border-2 border-ink ${status === 'full' ? 'bg-ink' : 'bg-card'}`} />;
}
