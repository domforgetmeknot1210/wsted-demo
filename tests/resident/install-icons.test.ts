// F15 and F16: install icons exist at the size the manifest promises, and no label is below the design system's 12 px.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';

const root = path.resolve(__dirname, '../..');
const pngSize = (f: string) => { const b = readFileSync(path.join(root, f)); expect(b.toString('latin1', 1, 4)).toBe('PNG'); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };

describe('install icons', () => {
  it('has 192 and 512 px icons, plain and maskable', () => {
    const icons = manifest().icons!;
    for (const purpose of ['any', 'maskable']) expect(icons.filter((i) => i.purpose === purpose).map((i) => i.sizes)).toEqual(['192x192', '512x512']);
    for (const i of icons) expect(pngSize(`public${i.src}`)).toBe(i.sizes);
  });
  it('has a 180 px Apple touch icon', () => { expect(pngSize('app/apple-icon.png')).toBe('180x180'); });
});

it('uses no text smaller than 12 px in any screen', () => {
  const files = (d: string): string[] => readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const small = ['app', 'components'].flatMap(files).filter((f) => f.endsWith('.tsx'))
    .flatMap((f) => [...readFileSync(path.join(root, f), 'utf8').matchAll(/text-\[(\d+)px\]/g)].filter((m) => Number(m[1]) < 12).map((m) => `${f}: ${m[0]}`));
  expect(small).toEqual([]);
});
