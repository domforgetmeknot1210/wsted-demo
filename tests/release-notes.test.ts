import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import pkg from '../package.json';
import { releaseNotes } from '@/lib/releaseNotes';

const file = readFileSync('CHANGELOG.md', 'utf8');
const notes = releaseNotes(file);

test('the newest notes match the version in package.json', () => {
  expect(pkg.version.startsWith(`${notes[0].version}.`) || pkg.version === notes[0].version).toBe(true);
});

test('every numbered version is read, with something to show', () => {
  expect(notes).toHaveLength(file.match(/^## \d/gm)!.length);
  for (const v of notes) {
    expect(v.intro).not.toBe('');
    expect(v.sections.length).toBeGreaterThan(0);
  }
});

test('the admin part, other headings and the "not live yet" note stay out', () => {
  const [v] = releaseNotes("## 2.0 (not live yet)\n\nIt's here.\n\n### Fixed\n\n- One thing.\n\n### For admins\n\n- The passcode.\n\n## Before 1.0\n\nDemos.\n");
  expect(v).toEqual({ version: '2.0', intro: 'It’s here.', sections: [{ title: 'Fixed', items: ['One thing.'] }] });
  expect(releaseNotes('## 1.0 (December 22, 2026)\n\nHi.\n')[0].date).toBe('December 22, 2026');
});
