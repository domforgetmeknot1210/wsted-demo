'use client';
import Link from 'next/link';
import { useRef } from 'react';
import { useObjectUrl } from './hooks';
import { btnSecondary, focus } from './ui';
import { RoleSwitcher } from '@/components/RoleSwitcher';

export function BackHeader({ title, meta }: { title: string; meta: string }) {
  return (
    <header className="flex items-center gap-3">
      <Link href="/op" aria-label="Back to queue" className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-rule bg-card ${focus}`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h1 className="truncate text-lg font-semibold">{title}</h1>
        <span className="label">{meta}</span>
      </div>
      <RoleSwitcher />
    </header>
  );
}

/** A photo tile: shows the photo or a quiet placeholder, with a caption. */
export function PhotoTile({ blob, caption, empty }: { blob?: Blob | null; caption: string; empty: string }) {
  const url = useObjectUrl(blob);
  return (
    <figure className="relative flex h-[150px] flex-col justify-end overflow-hidden rounded-xl bg-rule p-2.5">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- object URL of a local blob
        <img src={url} alt={caption} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center px-3 text-center text-xs text-quiet">{empty}</span>
      )}
      <figcaption className="label relative w-fit rounded bg-card/90 px-1.5 py-0.5 text-ink!">{caption}</figcaption>
    </figure>
  );
}

/** After-photo capture: opens the rear camera on phones, a file picker elsewhere. */
export function PhotoCapture({ blob, onChange, caption, buttonLabel, disabled }: {
  blob: Blob | null; onChange: (b: Blob | null) => void; caption: string; buttonLabel: string; disabled?: boolean;
}) {
  const url = useObjectUrl(blob);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-2">
      <figure className={`relative flex h-[150px] flex-col justify-between overflow-hidden rounded-xl border-2 p-2.5 ${blob ? 'border-blue bg-wash' : 'border-dashed border-rule bg-card'}`}>
        {url && (
          // eslint-disable-next-line @next/next/no-img-element -- object URL of a local blob
          <img src={url} alt="Photo you just took" className="absolute inset-0 h-full w-full object-cover" />
        )}
        <figcaption className={`label relative mt-auto w-fit rounded bg-card/90 px-1.5 py-0.5 ${blob ? 'text-blue!' : ''}`}>{blob ? `${caption} · ready` : caption}</figcaption>
      </figure>
      <label className={`${btnSecondary} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue ${disabled ? 'pointer-events-none opacity-40' : ''}`}>
        {blob ? 'Retake photo' : buttonLabel}
        <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" disabled={disabled}
          onChange={(e) => { onChange(e.target.files?.[0] ?? null); e.target.value = ''; }} />
      </label>
    </div>
  );
}
