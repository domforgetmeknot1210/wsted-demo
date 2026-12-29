// Who is rating on this phone: everyone on the team shares the admin sign-in, so initials tell raters apart.
const KEY = 'wsted.initials';
export function savedInitials(): string { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } }
export function saveInitials(v: string) { try { localStorage.setItem(KEY, v); } catch { /* typed again next time */ } }
