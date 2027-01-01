import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { requestFor, sourcesOf } from '../src/request.js';

test('finds the file where the part was written, in the commit of that time', async () => {
  const repo = mkdtempSync(join(tmpdir(), 'whopainted-test-'));
  const git = (...rest) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...rest], { encoding: 'utf8' });
  try {
    git('init', '-q');
    mkdirSync(join(repo, 'src'));
    writeFileSync(join(repo, 'src/side-nav.tsx'), '<nav className="bg-slate-900 text-white p-4"><a>Partners</a><a>Chats</a></nav>');
    writeFileSync(join(repo, 'src/other.tsx'), '<div className="flex"><a>Chats</a></div>');
    git('add', '.'); git('commit', '-qm', 'one');
    const old = git('rev-parse', 'HEAD').trim();
    git('rm', '-q', 'src/side-nav.tsx'); git('commit', '-qm', 'two');
    assert.deepEqual(await sourcesOf(repo, old, [['nav', 'bg-slate-900 text-white p-4', ''], ['a', '', 'Partners'], ['a', '', 'Chats']]), ['src/side-nav.tsx', 'src/other.tsx']);
    assert.deepEqual(await sourcesOf(repo, old, [['a', '', '--help'], ['a', '', '"; echo no']]), []);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('the request names the part, both commits, both pictures and what differs', () => {
  const look = { parts: [['nav', 'menu', ''], ['a', '', 'Tasks']], style: { 'background-color': 'rgb(0, 0, 0)' }, box: [0, 0, 200, 800], behind: 'rgb(0, 0, 0)' };
  const text = requestFor({
    then: { ...look, version: { sha: 'aaaaaaaaaaaa', date: '2024-04-19T00:00:00Z', message: 'apps page' }, picture: '/p/then.png' },
    today: { ...look, style: { 'background-color': 'rgb(255, 255, 255)' }, behind: 'rgb(255, 255, 255)', picture: '/p/today.png' },
    until: { sha: 'bbbbbbbbbbbb', date: '2024-11-23T00:00:00Z', message: 'new sidebar', unsure: 2 }, sources: ['src/nav.tsx'], page: '/',
  });
  for (const part of ['<nav class="menu">', 'aaaaaaaaaa (19 April 2024, "apps page")', 'bbbbbbbbbb (23 November 2024', 'one of the 2 commit(s)', '/p/then.png', '/p/today.png', 'git show aaaaaaaaaa:src/nav.tsx', 'background: rgb(0, 0, 0) then, rgb(255, 255, 255) today']) assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /undefined|null|NaN/);
});
