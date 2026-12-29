'use client';
import { useEffect, useState } from 'react';
import type { DataStore } from '@/lib/data/DataStore';

/** The reporter's photo. The server deletes a resident's photo after a day and the crew's after 30, so an older spot has none. `optional`: leave no gap then. */
export function BeforePhoto({ store, tagId, className, optional = false }: { store: DataStore; tagId: string; className: string; optional?: boolean }) {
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
    return <img src={url} alt="Before photo from the reporter" className={`w-full bg-rule object-cover ${className}`} />;
  }
  if (optional) return null;
  return (
    <div className={`flex w-full items-center justify-center bg-rule text-sm text-quiet ${className}`}>
      {state === 'loading' ? 'Loading photo…' : 'No photo'}
    </div>
  );
}
