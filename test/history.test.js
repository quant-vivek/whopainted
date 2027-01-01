import assert from 'node:assert/strict';
import { test } from 'node:test';
import { managerOf, reasonOf, pageKey, pnpmFor } from '../src/build.js';
import { markUnsure } from '../src/git.js';

test('a change right after commits that could not be shown may belong to any of them', () => {
  const steps = ['fine', 'broken', 'broken', 'fine', 'same page', 'fine'].map((state, at) => ({ sha: String(at), usable: state !== 'broken' }));
  markUnsure(steps);
  assert.deepEqual(steps.map(({ unsure }) => unsure), [0, 0, 0, 2, 0, 0]);
});

test('commits that only touch docs, tests or checks are the same page', () => {
  const page = [{ path: 'src/app.tsx', blob: 'a' }];
  assert.equal(pageKey(page), pageKey([...page, { path: 'README.md', blob: 'b' }, { path: 'src/app.test.tsx', blob: 'c' }, { path: '.github/workflows/ci.yml', blob: 'd' }]));
  assert.notEqual(pageKey(page), pageKey([{ path: 'src/app.tsx', blob: 'z' }]));
});

test('each lockfile is read by a pnpm of its own time', () => {
  assert.deepEqual(["lockfileVersion: '6.0'\n", "lockfileVersion: '9.0'\n", "---\nlockfileVersion: '9.0'\n"].map(pnpmFor), ['8', '10', '12']);
});

test('a failed build is explained by its error, not by its warnings', () => {
  assert.equal(reasonOf({ stderr: 'npm warn old\n[Browserslist] Could not parse\nerror during build:\n[vite:css] no such font\n    at foo (bar.js:1:2)' }), '[vite:css] no such font');
});

test('the lockfile says which package manager to use', () => {
  const files = (...paths) => paths.map((path) => ({ path, blob: 'x' }));
  assert.equal(managerOf(files('package.json', 'package-lock.json')), 'npm');
  assert.equal(managerOf(files('package-lock.json', 'pnpm-lock.yaml')), 'pnpm');
  assert.equal(managerOf(files('package.json', 'yarn.lock')), 'yarn');
  assert.equal(managerOf(files('examples/one/package-lock.json')), undefined);
});

test('an install that was stopped for taking too long is not called broken', () => {
  assert.match(reasonOf({ stderr: 'error Something half done', killed: true }), /timed out/);
});
