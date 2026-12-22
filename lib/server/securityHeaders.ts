// The headers every page and API answer carries (used by next.config.ts). They tell the browser what this app may
// load, talk to and ask for, so that code slipped into a page has nowhere to send data and cannot frame the app.

/** The map's styles and tiles (lib/ui/map.ts). */
const MAP = 'https://tiles.openfreemap.org';

export function securityHeaders(env: { supabaseUrl?: string; dev?: boolean }) {
  // Supabase: photo links (https) and live updates (wss), for this project's address only.
  const supabase = env.supabaseUrl ? [new URL(env.supabaseUrl).origin, new URL(env.supabaseUrl).origin.replace(/^http/, 'ws')] : [];
  const csp: Record<string, string[]> = {
    'default-src': ["'self'"],
    // Next.js puts its start-up data in inline scripts. A per-request nonce would turn off its prebuilt pages.
    'script-src': ["'self'", "'unsafe-inline'", ...(env.dev ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'blob:', 'data:', MAP, ...supabase.slice(0, 1)],
    'font-src': ["'self'"],
    'connect-src': ["'self'", MAP, ...supabase, ...(env.dev ? ['ws:'] : [])],
    'worker-src': ["'self'", 'blob:'], // MapLibre
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return [
    { key: 'Content-Security-Policy', value: Object.entries(csp).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ') },
    // Camera and location for this app only; nothing else it never uses.
    { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=(), payment=(), usb=()' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  ];
}
