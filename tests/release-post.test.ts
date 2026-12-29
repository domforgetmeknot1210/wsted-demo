import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { datedVersions, toPost } from '../scripts/release.mjs';

const FILE = `# Notes

## 1.4 (not live yet)

Soon.

## 1.3 (January 2, 2027)

Third.

### For admins

- A line.

## 1.2.1 (December 24, 2026)

Second.

## 1.2 (December 24, 2026)

First.

## Before 1.0

Demos.
`;
const COMMITS = [
  { commit: 'e', version: '1.4.0' }, { commit: 'd', version: '1.3.0' }, { commit: 'c', version: '1.3.0' },
  { commit: 'b', version: '1.2.1' }, { commit: 'a', version: '1.2.0' },
];

test('only versions with a date are posted, on the commit that finished them, oldest first', () => {
  expect(toPost(FILE, ['v1.2.0'], COMMITS)).toEqual([
    { version: '1.2.1', tag: 'v1.2.1', title: 'WSTED 1.2.1', notes: 'Second.', commit: 'b' },
    { version: '1.3.0', tag: 'v1.3.0', title: 'WSTED 1.3', notes: 'Third.\n\n### For admins\n\n- A line.', commit: 'd' },
  ]);
});

test('a version that already has a release is never posted again', () => {
  expect(toPost(FILE, ['v1.2.0', 'v1.2.1', 'v1.3.0'], COMMITS)).toEqual([]);
});

test('a version without a commit on main says so', () => {
  expect(toPost(FILE, ['v1.2.0', 'v1.2.1'], [])[0].commit).toBeUndefined();
});

test('every version in CHANGELOG.md is either marked "not live yet" or has a full date', () => {
  const file = readFileSync('CHANGELOG.md', 'utf8');
  const waiting = file.match(/^## \d\S* \(not live yet\)$/gm) ?? [];
  expect(datedVersions(file).length + waiting.length).toBe(file.match(/^## \d/gm)!.length);
});
