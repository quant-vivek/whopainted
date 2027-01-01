#!/usr/bin/env node
// Run inside a project: opens every version of it once, then shows the newest one with its history.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { supportOf } from '../src/support.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { few: { type: 'string' }, port: { type: 'string', default: '4848' }, help: { type: 'boolean', short: 'h' } } });
if (values.help) {
  console.log(`whopainted [folder]     show this project, or the one in the folder, with its history
  --few 8               only 8 versions spread over its history, to try it first
  --port 4848           where to open it

Needs a project in git that is built with Vite and has an npm or pnpm lockfile, or is plain HTML.
It builds old versions, so it runs the build code they had. Only use it on projects you trust.`);
  process.exit(0);
}
const stop = (why) => { console.error(why); process.exit(1); };
const git = (...rest) => execFileSync('git', ['-C', resolve(positionals[0] ?? '.'), ...rest], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
let repo; let head;
try { repo = git('rev-parse', '--show-toplevel'); head = git('rev-parse', 'HEAD'); } catch { stop('This folder is not a git project with commits.'); }
if (values.few && !(Number(values.few) >= 2)) stop('--few needs a number of 2 or more.');
if (!existsSync(chromium.executablePath())) stop('It needs a browser to open old versions in. Install it once with:\n\n  npx playwright@1.57 install chromium\n');

const files = git('ls-tree', '-r', '--name-only', 'HEAD').split('\n').map((path) => ({ path }));
const { why } = supportOf(files);
if (why) stop(`${why}\n\nTell me if you would like to see that change: https://github.com/quant-vivek/whopainted/issues`);
const count = Number(git('rev-list', '--count', '--first-parent', 'HEAD'));
if (!values.few && count > 500) console.log(`This project has ${count} commits, which can take hours the first time. Try --few 20 first.`);

const home = join(homedir(), '.cache', 'whopainted');
const name = `${basename(repo)}-${createHash('sha1').update(repo).digest('hex').slice(0, 8)}`;
const out = join(home, 'captures', name);
const mark = join(out, 'made-from');
const made = `${head} ${values.few ?? 'all'}`;
const run = (script, ...rest) => spawnSync(process.execPath, [fileURLToPath(new URL(`../src/${script}`, import.meta.url)), ...rest], { stdio: 'inherit', env: { ...process.env, WHOPAINTED_CACHE: join(home, 'builds'), PORT: values.port } }).status;
if (!existsSync(mark) || readFileSync(mark, 'utf8') !== made) {
  console.log(`Opening ${values.few ? `${values.few} versions` : 'every version'} of ${basename(repo)}. The first time can take a while, as each one is built. Later runs reuse that.`);
  if (run('capture.js', repo, out, ...(values.few ? [values.few] : [])) !== 0) process.exit(1);
  writeFileSync(mark, made);
}
// In this same process, so that stopping the command stops the page too.
process.env.PORT = values.port;
process.argv[2] = out;
await import('../src/serve.js');
