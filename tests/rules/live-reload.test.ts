// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Channel, ChangeMessage } from '@/lib/data/DataStore';
import { liveReload } from '@/lib/ui/liveReload';

const handlers = new Map<Channel, (m: ChangeMessage) => void>();
const store = { subscribe: (c: Channel, h: (m: ChangeMessage) => void) => { handlers.set(c, h); return () => { handlers.delete(c); }; } };
const change = (c: 'tags' | 'zones') => handlers.get(c)?.({ channel: c });
let hidden = false;
const show = (visible: boolean) => { hidden = !visible; document.dispatchEvent(new Event('visibilitychange')); };

beforeEach(() => { vi.useFakeTimers(); hidden = false; Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); });
afterEach(() => { vi.useRealTimers(); handlers.clear(); });

describe('liveReload', () => {
  it('loads now, then once for a burst of changes, and keeps going while changes keep coming', () => {
    const load = vi.fn();
    const stop = liveReload(store, ['tags', 'zones'], load, 1000);
    vi.advanceTimersByTime(0);
    expect(load).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) { change('tags'); change('zones'); }
    vi.advanceTimersByTime(1000);
    expect(load).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 30; i++) { change('tags'); vi.advanceTimersByTime(100); } // 3 s of steady changes
    expect(load.mock.calls.length).toBeGreaterThanOrEqual(4);
    stop();
  });
  it('waits while nobody is looking, then loads once', () => {
    const load = vi.fn();
    const stop = liveReload(store, ['tags'], load, 1000);
    vi.advanceTimersByTime(0);
    show(false);
    for (let i = 0; i < 5; i++) { change('tags'); vi.advanceTimersByTime(2000); }
    expect(load).toHaveBeenCalledTimes(1);
    show(true); vi.advanceTimersByTime(1000);
    expect(load).toHaveBeenCalledTimes(2);
    show(false); show(true); vi.advanceTimersByTime(5000);
    expect(load).toHaveBeenCalledTimes(2); // nothing changed in between
    stop();
  });
  it('stops for good', () => {
    const load = vi.fn();
    liveReload(store, ['tags'], load)();
    vi.advanceTimersByTime(5000);
    expect(load).not.toHaveBeenCalled();
    expect(handlers.size).toBe(0);
  });
});
