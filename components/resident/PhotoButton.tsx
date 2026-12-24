'use client';
import type { ReactNode } from 'react';

/** A button that opens the phone's camera and hands over the photo. */
export function PhotoButton({ className, children, onPhoto }: { className: string; children: ReactNode; onPhoto: (f: File) => void }) {
  return (
    <label className={`relative cursor-pointer ${className} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink`}>
      <input type="file" accept="image/*" capture="environment" className="sr-only"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPhoto(f); }} />
      {children}
    </label>
  );
}

export function PlusIcon() {
  return <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" className="mr-2.5"><path d="M10 3.5v13M3.5 10h13" /></svg>;
}

export function CameraIcon() {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" className="mr-2.5"><path d="M3 8h4l2-3h6l2 3h4v11H3z" /><circle cx="12" cy="13" r="3.5" /></svg>;
}
