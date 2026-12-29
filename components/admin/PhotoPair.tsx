'use client';
// A spot before and after, side by side, while its photos are still kept.
import { useEffect, useState } from 'react';
import type { BuildingReportRow } from '@/lib/rules/buildingReport';
import type { DataStore } from '@/lib/data/DataStore';
import type { PhotoKind } from '@/lib/data/types';

type Urls = Partial<Record<PhotoKind, string>>;

function Side({ url, word, gone, name }: { url?: string; word: string; gone: string; name: string }) {
  return (
    <figure className="flex min-w-0 flex-1 flex-col gap-1">
      {url
        // eslint-disable-next-line @next/next/no-img-element -- a blob: object URL
        ? <img src={url} alt={`${name}, ${word.toLowerCase()}`} className="aspect-[4/3] w-full rounded-2xl bg-rule object-cover" />
        : <div className="flex aspect-[4/3] w-full items-center justify-center rounded-2xl bg-ground px-3 text-center text-xs text-quiet">{gone}</div>}
      <figcaption className="text-xs font-semibold">{word}</figcaption>
    </figure>
  );
}

export function PhotoPair({ store, tagId, name, row }: { store: DataStore; tagId: string; name: string; row: Pick<BuildingReportRow, 'state' | 'afterPhoto' | 'byCrew'> }) {
  const { byCrew } = row;
  const [urls, setUrls] = useState<Urls | null>(null);
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    store.listPhotos({ tagId }).then((photos) => {
      if (!alive) return;
      const found: Urls = {};
      for (const p of photos) if (p.blob && (byCrew || p.kind !== 'before')) { found[p.kind] = URL.createObjectURL(p.blob); made.push(found[p.kind]!); }
      setUrls(found);
    }).catch(() => { if (alive) setUrls({}); });
    return () => { alive = false; made.forEach((u) => URL.revokeObjectURL(u)); };
  }, [store, tagId, byCrew]);
  if (urls && !urls.before && !urls.after) return null;
  const waiting = urls ? null : 'Loading…';
  return (
    <div className="flex gap-2.5 print:max-w-md">
      <Side url={urls?.before} word="Before" gone={waiting ?? (byCrew ? 'No longer kept' : 'Logged by a neighbor, so the photo isn’t shared')} name={name} />
      <Side url={urls?.after} word="After" gone={waiting ?? (row.afterPhoto ? 'No longer kept' : row.state === 'street' ? 'Not cleaned yet' : 'No after photo')} name={name} />
    </div>
  );
}
