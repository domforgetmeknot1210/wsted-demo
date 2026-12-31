// Posts a GitHub release for each version in CHANGELOG.md that has a date and no release yet, with the notes as written.
// `node scripts/release.mjs` only says what it would post. `--publish` posts it: .github/workflows/release.yml does that
// when something is merged into main. The date is the go-ahead, so a version marked "not live yet" is never posted.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DATE = /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}$/;

/** The versions that have a date, newest first, with the text under each heading. */
export function datedVersions(markdown) {
  return markdown.split(/^## /m).slice(1).flatMap((block) => {
    const [heading, ...rest] = block.split('\n');
    const h = /^(\d+\.\d+(?:\.\d+)?) \((.+)\)$/.exec(heading.trim());
    if (!h || !DATE.test(h[2])) return [];
    const full = h[1].split('.').length === 2 ? `${h[1]}.0` : h[1];
    return [{ version: full, tag: `v${full}`, title: `WSTED ${h[1]}`, notes: rest.join('\n').trim() }];
  });
}

/** What is left to post, oldest first, so the newest ends up on top. `versionAt` lists main's commits, newest first. */
export function toPost(markdown, publishedTags, versionAt) {
  return datedVersions(markdown)
    .filter((v) => !publishedTags.includes(v.tag))
    .map((v) => ({ ...v, commit: versionAt.find((c) => c.version === v.version)?.commit }))
    .reverse();
}

const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
const lines = (s) => s.split('\n').filter(Boolean);

/** Main's commits that changed the notes. The last one of a version is the one that finished it. */
function versionCommits() {
  return lines(run('git', 'log', '--first-parent', '--format=%H', '--', 'CHANGELOG.md'))
    .map((commit) => ({ commit, version: JSON.parse(run('git', 'show', `${commit}:package.json`)).version }));
}

const workflowsAt = (commit) => run('git', 'ls-tree', '-r', commit, '.github/workflows');

/** Waits for Vercel to finish with main's newest commit, so nothing is announced before it is live. That commit holds every version before it. */
async function waitUntilLive(repo, commit) {
  for (let i = 0; i < 40; i++) {
    const state = run('gh', 'api', `repos/${repo}/commits/${commit}/status`, '--jq', '[.statuses[] | select(.context | startswith("Vercel"))][0].state // "none"');
    if (state === 'success') return;
    if (state === 'failure' || state === 'error') throw new Error(`Vercel could not put ${commit} live, so its notes were not posted.`);
    await new Promise((r) => setTimeout(r, 15_000));
  }
  throw new Error(`Vercel did not report ${commit} as live within 10 minutes, so its notes were not posted. Run this again once it is.`);
}

async function main() {
  const publish = process.argv.includes('--publish');
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('Set GITHUB_REPOSITORY to owner/name.');
  const say = (text) => {
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`);
  };

  const markdown = readFileSync('CHANGELOG.md', 'utf8');
  const newest = datedVersions(markdown)[0]?.tag;
  const published = lines(run('gh', 'api', '--paginate', `repos/${repo}/releases`, '--jq', '.[].tag_name'));
  const posts = toPost(markdown, published, versionCommits());
  if (!posts.length) say('Nothing to post: every version with a date already has a release.');

  for (const p of posts) {
    if (!p.commit) { say(`${p.title} is left alone: no commit on main has version ${p.version} in package.json.`); continue; }
    // GitHub refuses a workflow's own token a tag on a commit whose workflow files differ from main's.
    if (workflowsAt(p.commit) !== workflowsAt('HEAD')) {
      const form = new URLSearchParams({ tag: p.tag, target: p.commit, title: p.title, body: p.notes });
      say(`${p.title} has to be published by hand, because the workflow files have changed since: https://github.com/${repo}/releases/new?${form}`);
      continue;
    }
    if (publish) {
      await waitUntilLive(repo, run('git', 'rev-parse', 'HEAD'));
      run('gh', 'release', 'create', p.tag, '--repo', repo, '--target', p.commit, '--title', p.title, '--notes', p.notes, `--latest=${p.tag === newest}`);
    }
    say(`${publish ? 'Posted' : 'Would post'} ${p.title} as ${p.tag}, on commit ${p.commit}:\n\n${p.notes}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
