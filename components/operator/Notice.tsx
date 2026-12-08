import type { ReactNode } from 'react';

/**
 * A message in ink with a word and an icon, never colour alone. Orange is reserved for overdue, so errors use this.
 * Errors announce themselves (role alert); done messages are polite (role status).
 */
export function Notice({ kind, children }: { kind: 'error' | 'done'; children?: ReactNode }) {
  const error = kind === 'error';
  return (
    <p role={error ? 'alert' : 'status'} className={`flex items-start gap-2.5 rounded-xl bg-card p-3 text-sm font-semibold ${error ? 'border-2 border-ink' : 'border border-ink'}`}>
      <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink font-mono text-xs text-ground">{error ? '!' : '✓'}</span>
      <span><span className="label mr-1.5 text-ink!">{error ? 'Problem' : 'Done'}</span>{children}</span>
    </p>
  );
}
