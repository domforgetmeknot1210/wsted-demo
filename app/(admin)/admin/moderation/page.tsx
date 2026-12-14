'use client';
// A5: review reports from new reporters. Approve opens the tag; Reject closes it.
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '@/components/useStore';
import { ageMinutes, COMMON_ERRORS, errorText, fmtMin } from '@/components/admin/helpers';
import type { DataStore } from '@/lib/data/DataStore';
import type { Profile, Tag, Zone } from '@/lib/data/types';
import { RULES } from '@/lib/rules/config';
import { REJECT_REASON_WORDS, tagDetails, tagStatusWord } from '@/lib/ui/status';

type Reason = keyof typeof REJECT_REASON_WORDS;

function BeforePhoto({ store, tagId }: { store: DataStore; tagId: string }) {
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

export default function ModerationPage() {
  const store = useStore();
  const [tags, setTags] = useState<Tag[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [people, setPeople] = useState<Profile[]>([]);
  const [now, setNow] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!store) return;
    try {
      const [t, z, p] = await Promise.all([store.listTags({ statuses: ['reported'] }), store.listZones(), store.listProfiles()]);
      setNow(new Date().toISOString());
      setTags(t.sort((a, b) => a.createdAt.localeCompare(b.createdAt))); setZones(z); setPeople(p);
    } catch { /* signed out mid-load */ }
    setLoaded(true);
  }, [store]);

  useEffect(() => {
    if (!store) return;
    const first = setTimeout(load, 0);
    const off = store.subscribe('tags', () => { load(); });
    return () => { clearTimeout(first); off(); };
  }, [store, load]);

  async function decide(id: string, decision: 'approve' | 'reject', reason?: Reason) {
    if (!store) return;
    setBusyId(id);
    setErrors((e) => { const n = { ...e }; delete n[id]; return n; });
    try { await store.moderate(id, decision, reason); await load(); } catch (e) {
      setErrors((x) => ({ ...x, [id]: errorText(e, { ...COMMON_ERRORS, bad_transition: 'Someone already decided this report.' }, 'Could not save. Try again.') }));
    }
    setBusyId(null);
  }

  const zoneName = (id: string) => zones.find((z) => z.id === id)?.name ?? id;
  const who = (id: string) => people.find((p) => p.id === id);

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-3xl font-bold">Moderation</h1>
        <span className="label">{tags.length} waiting · demo data</span>
      </div>
      <p className="max-w-2xl text-quiet">Reports from new reporters wait here until someone looks at the photo. Everyone&apos;s first {RULES.newReporterModeration} reports are reviewed.</p>

      {loaded && tags.length === 0 && (
        <div className="rounded-xl border border-rule bg-card p-8">
          <p className="text-lg font-semibold">Nothing to review.</p>
          <p className="mt-1 text-quiet">New reports from first-time reporters will show up here.</p>
        </div>
      )}

      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4">
        {store && tags.map((t) => {
          const reporter = who(t.reporterId);
          return (
            <li key={t.id} className="flex flex-col gap-3 rounded-xl border border-rule bg-card p-4">
              <BeforePhoto store={store} tagId={t.id} />
              <div className="flex flex-col gap-1 text-sm">
                <span className="font-semibold">{[zoneName(t.zoneId), tagDetails(t)].filter(Boolean).join(' · ')}</span>
                <span className="label text-ink!">{tagStatusWord(t.status)}</span>
                <span className="label">Reported {fmtMin(ageMinutes(t.createdAt, now))} ago · #{t.id.slice(-6)}</span>
                <span className="text-quiet">By {reporter?.displayName ?? 'unknown'}{reporter ? ` · ${reporter.reportCount} ${reporter.reportCount === 1 ? 'report' : 'reports'}` : ''}</span>
              </div>
              <div className="mt-auto flex flex-col gap-2">
                <button onClick={() => decide(t.id, 'approve')} disabled={busyId === t.id} className="h-11 rounded-lg border-2 border-action-edge bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-40">Approve</button>
                <div role="group" aria-label="Reject this report" className="flex flex-wrap items-center gap-2">
                  <span className="label">Reject as</span>
                  {(Object.keys(REJECT_REASON_WORDS) as Reason[]).map((r) => (
                    <button key={r} onClick={() => decide(t.id, 'reject', r)} disabled={busyId === t.id} className="h-11 flex-1 rounded-lg border border-ink px-4 text-sm font-semibold disabled:opacity-40">{REJECT_REASON_WORDS[r]}</button>
                  ))}
                </div>
              </div>
              {errors[t.id] && <p role="alert" className="text-sm">{errors[t.id]}</p>}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
