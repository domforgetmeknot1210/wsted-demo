// MapLibre runs its tile work in a Web Worker. Bundlers do not emit that file, so copy it into
// public/ where components/TagMap.tsx points setWorkerUrl at it. Runs before dev and build.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const dist = join(dirname(require.resolve('maplibre-gl/package.json')), 'dist');
mkdirSync('public/maplibre', { recursive: true });
copyFileSync(join(dist, 'maplibre-gl-worker.mjs'), 'public/maplibre/maplibre-gl-worker.mjs');
console.log('Copied the MapLibre worker to public/maplibre/');
