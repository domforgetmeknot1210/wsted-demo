import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { zip } from '@/lib/ui/zip';

// Python's own zip reader checks every header and check value, so this is a second opinion and not our code reading itself.
it('makes a zip other programs can open', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'zip-'));
  const photo = new Uint8Array(5000).map((_, i) => (i * 7) % 256);
  const blob = zip([{ name: 'answers.csv', bytes: new TextEncoder().encode('a,b\r\n') }, { name: 'ñ-plain.jpg', bytes: photo }]);
  writeFileSync(path.join(dir, 'a.zip'), new Uint8Array(await blob.arrayBuffer()));
  const names = execFileSync('python3', ['-I', '-c', 'import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nz.extract(z.namelist()[1],sys.argv[2])\nopen(sys.argv[2]+"/names","w",encoding="utf-8").write("|".join(z.namelist()))', path.join(dir, 'a.zip'), dir]);
  expect(names.toString()).toBe('');
  expect(readFileSync(path.join(dir, 'names'), 'utf8')).toBe('answers.csv|ñ-plain.jpg');
  expect(new Uint8Array(readFileSync(path.join(dir, 'ñ-plain.jpg')))).toEqual(photo);
});
