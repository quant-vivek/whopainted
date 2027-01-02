// Captures a page that shows two folders of its own in frames: one that is there, and one that is not.
// Each used to be answered with the page itself, which opened itself inside itself without end.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from '../src/browser.js';

const LIMIT = 45_000;
const folder = mkdtempSync(join(tmpdir(), 'whopainted-frames-'));
const [repo, out] = [join(folder, 'page'), join(folder, 'capture')];
const git = (...rest) => execFileSync('git', ['-C', repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...rest]);
const page = (words) => `<!doctype html><title>Frames</title><h1>${words}</h1><p>0 copies inside</p><script>if (window !== top) { const count = top.document.querySelector('p'); count.textContent = (parseInt(count.textContent, 10) + 1) + ' copies inside'; }</script><iframe src="demo/"></iframe><iframe src="gone/"></iframe>`;
const check = async (name, run) => { await run(); console.log(`ok  ${name}`); };
let server; let browser;
try {
  mkdirSync(join(repo, 'demo'), { recursive: true });
  git('init', '-q');
  writeFileSync(join(repo, 'demo', 'index.html'), '<!doctype html><title>Demo</title><b>The demo</b>');
  for (const words of ['Good morning', 'Good evening everyone']) { writeFileSync(join(repo, 'index.html'), page(words)); git('add', '-A'); git('commit', '-qm', words); }

  await check('the capture comes to an end', () => execFileSync(process.execPath, ['src/capture.js', repo, out], { timeout: LIMIT, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, WHOPAINTED_CACHE: join(folder, 'cache') } }));
  const { versions, elements } = JSON.parse(readFileSync(join(out, 'history.json'), 'utf8'));
  await check('with both versions in it', () => assert.equal(versions.length, 2));
  await check('and the page at most once inside itself', () => assert.equal(elements.find(({ today }) => today.tag === 'p').today.text, '1 copies inside'));

  server = spawn(process.execPath, ['src/serve.js', out], { env: { ...process.env, PORT: '4856' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', () => reject(new Error('the server stopped'))); });
  browser = await launch();
  // In a window of the captured width, and in a wider one, where the viewer puts the page in a frame itself.
  for (const width of [1280, 1700]) {
    const tab = await browser.newPage({ viewport: { width, height: 900 } });
    await tab.goto('http://127.0.0.1:4856/', { waitUntil: 'commit' });
    await tab.waitForTimeout(3000);
    const before = tab.frames().length;
    await tab.waitForTimeout(1500);
    await check(`the viewer does not nest without end at ${width}`, async () => {
      assert.equal(tab.frames().length, before, 'the number of frames still grows');
      assert.ok(before < 14, `${before} frames`);
      const texts = await Promise.all(tab.frames().map((frame) => frame.evaluate(() => document.body?.innerText ?? '').catch(() => '')));
      assert.ok(texts.some((text) => text.includes('Good evening everyone')) && texts.includes('The demo'));
    });
    await tab.close();
  }
} finally {
  await browser?.close();
  server?.removeAllListeners('exit'); server?.kill();
  rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
}
