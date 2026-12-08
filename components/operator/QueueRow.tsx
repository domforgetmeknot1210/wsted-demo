import Link from 'next/link';
import type { QueueItem } from '@/lib/data/DataStore';
import type { Profile, Zone } from '@/lib/data/types';
import { tagStatusWord } from '@/lib/ui/status';
import { dropoffStatusWord, formatAge, formatDistance, markKind, tagDetailLine } from './helpers';
import { DropoffMark, TagMark } from './Mark';
import { focus } from './ui';

/** One queue row. Tags have no street address, so the title is zone + distance; drop-offs show their name. */
export function QueueRow({ item, role, zones }: { item: QueueItem; role: Profile['role']; zones: Zone[] }) {
  const dist = formatDistance(item.distanceM);
  const age = formatAge(item.ageMinutes);
  if (item.kind === 'dropoff' && item.dropoff) {
    const d = item.dropoff;
    return (
      <Link href={`/op/dropoff/${d.id}`} className={`flex min-h-16 items-center gap-3.5 border-b border-rule py-3.5 ${focus}`}>
        <DropoffMark status={d.status} />
        <span className="flex flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-semibold">Drop-off · {d.name}</span>
          <span className="label">Reported full{dist ? ` · ${dist}` : ''}</span>
        </span>
        <span className="flex flex-col items-end gap-0.5">
          <span className="text-[13px] font-semibold">{dropoffStatusWord(d.status)}</span>
          <span className="label">{age}</span>
        </span>
      </Link>
    );
  }
  const t = item.tag;
  if (!t) return null;
  const zone = zones.find((z) => z.id === t.zoneId)?.name ?? 'Williamsburg';
  const overdue = t.status === 'overdue' && role === 'contractor';
  const mine = t.status === 'assigned' || t.status === 'on_site';
  return (
    <Link href={`/op/job/${t.id}`} className={`flex min-h-16 items-center gap-3.5 border-b border-rule py-3.5 ${focus}`}>
      <TagMark kind={markKind(t, item.ageMinutes, role)} />
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold">{zone}{dist ? ` · ${dist}` : ''}</span>
        <span className="label">{tagDetailLine(t)}</span>
      </span>
      <span className="flex flex-col items-end gap-0.5">
        <span className={`text-[13px] font-semibold ${overdue ? 'text-overdue' : ''}`}>{mine ? 'Yours · ' : ''}{tagStatusWord(t.status, role)}</span>
        <span className={`label ${overdue ? 'text-overdue!' : ''}`}>{age}</span>
      </span>
    </Link>
  );
}
