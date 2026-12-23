// What this phone agreed to. Kept on the phone so the intro shows once; the server keeps its own record (acceptTerms).
import { TERMS_VERSION } from '@/lib/rules/terms';

const KEY = 'wsted.terms';
/** `saved`: the server has it too. */
export interface Consent { version: string; at: string; saved?: boolean }

const listeners = new Set<() => void>();
// Used when the browser refuses storage (some private windows): the answer then lasts until the page is closed.
let memory: string | null = null;

function raw(): string | null {
  try { return localStorage.getItem(KEY) ?? memory; } catch { return memory; }
}

export function readConsent(): Consent | null {
  try {
    const c = JSON.parse(raw() ?? 'null') as Consent | null;
    return c?.version === TERMS_VERSION ? c : null;
  } catch { return null; }
}

export function writeConsent(c: Consent) {
  memory = JSON.stringify(c);
  try { localStorage.setItem(KEY, memory); } catch { /* memory only */ }
  listeners.forEach((l) => l());
}

export function onConsent(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
