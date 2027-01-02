import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { serveFolder } from '../src/server.js';

let folder; let site;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'whopainted-server-'));
  await mkdir(join(folder, 'demo')); await mkdir(join(folder, 'pictures'));
  await writeFile(join(folder, 'index.html'), 'the page');
  await writeFile(join(folder, 'demo', 'index.html'), 'the demo');
  site = await serveFolder(folder, { oneApp: true });
});
after(async () => { site.close(); await rm(folder, { recursive: true, force: true }); });
const get = (path) => fetch(site.url + path, { headers: { accept: 'text/html' } });

test('a folder with a page of its own shows that page, not the one at the top', async () => {
  assert.equal(await (await get('/demo/')).text(), 'the demo');
});
test('without the last slash it goes to the folder, so that its own files are found', async () => {
  const answer = await get('/demo?a=1');
  assert.equal(await answer.text(), 'the demo');
  assert.equal(answer.url, `${site.url}/demo/?a=1`);
});
test('every other address is for the router of the app', async () => {
  for (const path of ['/', '/settings', '/orders/12', '/pictures', '/pictures/']) assert.equal(await (await get(path)).text(), 'the page', path);
});
