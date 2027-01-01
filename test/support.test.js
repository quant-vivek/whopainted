import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inject } from '../src/inject.js';
import { supportOf } from '../src/support.js';

const of = (...paths) => supportOf(paths.map((path) => ({ path })));

test('Vite with npm, pnpm or yarn, and plain HTML, can be shown', () => {
  assert.equal(of('package.json', 'package-lock.json', 'vite.config.ts', 'index.html').kind, 'vite');
  assert.equal(of('pnpm-lock.yaml', 'vite.config.js').kind, 'vite');
  assert.equal(of('yarn.lock', '.yarnrc.yml', 'vite.config.js').kind, 'vite');
  assert.equal(of('index.html', 'style.css').kind, 'plain');
});

test('what cannot be shown is explained by its own reason', () => {
  assert.match(of('package-lock.json', 'next.config.mjs').why, /Next\.js/);
  assert.match(of('bun.lockb', 'vite.config.js').why, /bun/);
  assert.match(of('vite.config.js', 'index.html').why, /no package-lock/);
  assert.match(of('pnpm-lock.yaml', 'apps/web/vite.config.ts').why, /apps\/web/);
  assert.match(of('package.json', 'package-lock.json').why, /no vite\.config/);
  assert.match(of('notes.txt').why, /no web page/);
  assert.match(of('svelte.config.js', 'vite.config.js', 'package-lock.json').why, /other than plain Vite/);
});

test('an example inside a library is not taken for the app', () => {
  assert.match(of('package.json', 'examples/demo/vite.config.js').why, /no vite\.config at the top/);
});

test('the scripts come first in any page, also in one without a head', () => {
  assert.equal(inject('<!doctype html><html><head lang="en"><title>x</title>', '<s>'), '<!doctype html><html><head lang="en"><s><title>x</title>');
  assert.equal(inject('<!doctype html><title>x</title>', '<s>'), '<!doctype html><s><title>x</title>');
  assert.equal(inject('<html lang="en"><header>x', '<s>'), '<html lang="en"><s><header>x');
  assert.equal(inject('<p>x', '<s>'), '<s><p>x');
});
