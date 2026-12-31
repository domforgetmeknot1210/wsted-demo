// pnpm score:photos <answers.csv> <checks.json>
// Scores a photo check against photos people rated. answers.csv comes from a Training photos download; checks.json holds
// what the check said for each photo id: { "<id>": { "waste": "yes", "size": "small", ... } }. Reads two files on this
// computer and prints the score. It calls no AI service and changes nothing.
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
// The rules are TypeScript with "@/" paths. Node reads the types itself and only needs help finding the files.
registerHooks({
  resolve(name, ctx, next) {
    const base = name.startsWith('@/') ? new URL(name.slice(2), root) : name.startsWith('.') && ctx.parentURL ? new URL(name, ctx.parentURL) : null;
    const file = base && `${fileURLToPath(base)}.ts`;
    return next(file && existsSync(file) ? pathToFileURL(file).href : name, ctx);
  },
});

const [csv, json] = process.argv.slice(2);
if (!csv || !json) { console.error('Usage: pnpm score:photos <answers.csv> <checks.json>'); process.exit(2); }
try {
  const { readRatedCsv, scorePhotoCheck, scoreWords } = await import('../lib/rules/photoScore.ts');
  const checks = JSON.parse(readFileSync(json, 'utf8'));
  if (!checks || typeof checks !== 'object' || Array.isArray(checks)) throw new Error('checks.json needs one answer for each photo id.');
  const score = scorePhotoCheck(readRatedCsv(readFileSync(csv, 'utf8')), checks);
  console.log(scoreWords(score));
  process.exitCode = score.pass ? 0 : 1;
} catch (e) { console.error(e.message); process.exitCode = 2; }
