// Gives the public page its own past: captures every version of site/index.html that is on main, at several
// window widths, and writes what the page needs to rewind itself. Usage: node tools/own-past.js [branch]
import { execFile, execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { launch } from '../src/browser.js';
import { pool } from '../src/pool.js';
import { serveFolder } from '../src/server.js';
import { toWebp } from './webp.js';

const PAGE = 'site/index.html';
const WIDTHS = [320, 360, 390, 600, 821, 1024, 1280]; // visitors get the widest one that fits their window; above 1280 the old pages hardly change
const branch = process.argv[2] ?? 'main';
const goal = resolve('out/public');
const work = await mkdtemp(join(tmpdir(), 'whopainted-own-'));
const repo = join(work, 'page');
const git = (folder, args, env) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', maxBuffer: 1e8, env: { ...process.env, ...env } });

const versions = git('.', ['log', '--first-parent', '--reverse', '--format=%H%x1f%aI%x1f%s', branch, '--', PAGE]).trim().split('\n').map((line) => {
  const [sha, date, message] = line.split('\x1f');
  return { sha, date, message, page: git('.', ['show', `${sha}:${PAGE}`]) };
});
// Today is the file in this folder, which may not be committed yet.
const today = await readFile(PAGE, 'utf8');
if (versions.at(-1).page !== today) versions.push({ date: new Date().toISOString(), message: 'today', page: today });

// The page is not at the top of this repository, so a small one is made in which it is. The frame for the demo app
// stays empty: the server of a capture answers 'app/' with the page itself, which would open itself again and again.
await mkdir(repo);
git(repo, ['init', '-q']);
for (const { date, message, page } of versions) {
  await writeFile(join(repo, 'index.html'), page.replaceAll("'app/'", "'about:blank'"));
  git(repo, ['add', '-A']);
  git(repo, ['-c', 'user.name=whopainted', '-c', 'user.email=none@localhost', '-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify', '--allow-empty', '-m', message], { GIT_AUTHOR_DATE: date });
}
const shas = git(repo, ['log', '--reverse', '--format=%H']).trim().split('\n');

await rm(join(goal, 'past'), { recursive: true, force: true });
await mkdir(join(goal, 'past'), { recursive: true });
// Marked with an attribute that a capture does not look at. A new id or class would make it another element.
const wanted = [...today.matchAll(/data-past="([\w-]+)">([^<]+)</g)].map(([, name, text]) => ({ name, text }));
const parts = Object.fromEntries(wanted.map(({ name }) => [name, {}]));
const files = new Map();
await pool(WIDTHS, 3, async (width) => {
  const out = join(work, String(width));
  await promisify(execFile)(process.execPath, ['src/capture.js', repo, out], { env: { ...process.env, WHOPAINTED_WIDTH: String(width) } });
  const history = JSON.parse(await readFile(join(out, 'history.json'), 'utf8'));
  const at = (step) => shas.indexOf(history.versions[step].sha);
  for (const { name, text } of wanted) {
    // The last look is today's, also when the newest commits changed something else.
    const { looks } = history.elements.filter((one) => one.today.text === text).reduce((most, one) => (one.looks.length > most.looks.length ? one : most));
    parts[name][width] = looks.slice(0, -1).map(({ picture, offset, size, ink, step }) => {
      files.set(picture, { from: join(out, 'looks', `${picture}.png`), to: join(goal, 'past', `${picture}.webp`) });
      return { picture, offset, size, ink, version: at(step) };
    }).reverse();
  }
});
await toWebp([...files.values()]);
await writeFile(join(goal, 'past', 'history.json'), JSON.stringify({ versions: versions.slice(0, -1).map(({ sha, date, message }) => ({ sha, date, message })), parts }));
await cp(PAGE, join(goal, 'index.html'));

// The picture that other sites show next to a link to the page.
const site = await serveFolder(goal);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
await page.goto(site.url);
await page.addStyleTag({ content: '.time { visibility: hidden; } .app { display: none; }' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(goal, 'card.png') });
await browser.close();
site.close();
await rm(work, { recursive: true, force: true });
for (const [name, looks] of Object.entries(parts)) console.log(`${name}: ${WIDTHS.map((width) => `${looks[width].length} looks at ${width}`).join(', ')}`);
console.log(`${versions.length - 1} earlier versions, ${files.size} pictures in ${join(goal, 'past')}`);
