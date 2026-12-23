'use client';
import { useEffect, useState } from 'react';
import type { DataStore } from '@/lib/data/DataStore';

/** The reporter's photo. The server deletes photos after a day, so an older spot has none. */
export function BeforePhoto({ store, tagId }: { store: DataStore; tagId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'none'>('loading');

  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    store.listPhotos({ tagId }).then((photos) => {
      const blob = photos.find((p) => p.kind === 'before')?.blob;
      if (!alive) return;
      if (blob) { made = URL.createObjectURL(blob); setUrl(made); setState('ready'); } else setState('none');
    }).catch(() => { if (alive) setState('none'); });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [store, tagId]);

  if (state === 'ready' && url) {
    // eslint-disable-next-line @next/next/no-img-element -- a blob: object URL, not an optimisable asset
    return <img src={url} alt="Before photo from the reporter" className="aspect-[4/3] w-full rounded-lg border border-rule object-cover" />;
  }
  return (
    <div className="label flex aspect-[4/3] w-full items-center justify-center rounded-lg border border-dashed border-rule">
      {state === 'loading' ? 'Loading photo…' : 'No photo'}
    </div>
  );
}
