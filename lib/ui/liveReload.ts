// Loads a screen now, and again when something it shows has changed. Changes that come close together make one load, and
// a screen nobody is looking at waits until it is looked at again, so one report does not make every open phone reload.
import type { Channel, DataStore } from '@/lib/data/DataStore';

export function liveReload(store: Pick<DataStore, 'subscribe'>, channels: Channel[], load: () => void, waitMs = 1000): () => void {
  let timer: ReturnType<typeof setTimeout> | null = setTimeout(run, 0);
  let missed = false;
  function run() {
    timer = null;
    if (document.hidden) { missed = true; return; }
    load();
  }
  const changed = () => { timer ??= setTimeout(run, waitMs); };
  const seen = () => { if (!document.hidden && missed) { missed = false; changed(); } };
  const offs = channels.map((c) => store.subscribe(c, changed));
  document.addEventListener('visibilitychange', seen);
  return () => { if (timer) clearTimeout(timer); offs.forEach((off) => off()); document.removeEventListener('visibilitychange', seen); };
}
