import type { Point } from '@/lib/data/types';
import { readDemoLocation } from './demo';

const WAIT_MS = 8_000;

/** Where this phone is, once. Undefined when location is off or slow: a photo is worth keeping without it. */
export function hereNow(): Promise<Point | undefined> {
  const demo = readDemoLocation();
  if (demo) return Promise.resolve(demo);
  return new Promise((done) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { done(undefined); return; }
    setTimeout(() => done(undefined), WAIT_MS); // the phone's own timeout does not run while it asks for permission
    navigator.geolocation.getCurrentPosition(
      (p) => done({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: Math.round(p.coords.accuracy) }),
      () => done(undefined), { enableHighAccuracy: true, maximumAge: 10_000, timeout: WAIT_MS },
    );
  });
}
