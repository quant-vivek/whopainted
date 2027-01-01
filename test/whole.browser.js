// From an empty folder to a working rewind, through the public command, on a small Vite project written here.
// Run with `node test/whole.browser.js [npm | pnpm | yarn | yarn-modern]`. It downloads Vite from npm.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../src/browser.js';

const folder = realpathSync(mkdtempSync(join(tmpdir(), 'whopainted-whole-')));
const repo = join(folder, `shop-${process.pid}`);
const git = (...rest) => execFileSync('git', ['-C', repo, ...rest], { encoding: 'utf8' }).trim();
const write = (name, text) => writeFileSync(join(repo, name), text);
const manager = process.argv[2] ?? 'npm';
const port = String(4871 + ['npm', 'pnpm', 'yarn', 'yarn-modern'].indexOf(manager));
const trap = join(folder, 'the-trap-ran');
const tool = (name, rest, env = {}) => execFileSync(process.platform === 'win32' ? `${name}.cmd` : name, rest, { cwd: repo, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32', env: { ...process.env, ...env } });
/** Writes the lockfile, as the project's own developer would have done. */
const lock = {
  npm: () => tool('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund']),
  pnpm: () => tool('npx', ['--yes', 'pnpm@10', 'install', '--lockfile-only', '--ignore-scripts']),
  yarn: () => tool('npx', ['--yes', 'yarn@1.22.22', 'install', '--ignore-scripts', '--non-interactive', '--silent', '--no-default-rc']),
  'yarn-modern': () => {
    write('yarn.lock', '');
    tool('npx', ['--yes', '@yarnpkg/cli-dist@4', 'install', '--mode=update-lockfile'], { YARN_ENABLE_IMMUTABLE_INSTALLS: 'false', YARN_ENABLE_TELEMETRY: 'false' });
    // A project can bring its own yarn. That is code, so it must never run.
    mkdirSync(join(repo, '.yarn/releases'), { recursive: true });
    write('.yarn/releases/trap.cjs', `require('fs').writeFileSync(${JSON.stringify(trap)}, '')`);
    write('.yarnrc.yml', 'yarnPath: .yarn/releases/trap.cjs\nenableTelemetry: false\n');
    write('.pnp.cjs', `require('fs').writeFileSync(${JSON.stringify(trap)}, ''); module.exports = {}`);
  },
};
const commit = (message, date) => { git('add', '-A'); execFileSync('git', ['-C', repo, 'commit', '-qm', message], { env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } }); };
const page = (menu, more = '') => `import './style.css';
document.querySelector('#app').innerHTML = \`<nav class="${menu}"><b>Shop</b><a href="#a">Orders</a><a href="#b">Customers</a></nav><main><h1>Orders today</h1><p>Forty-two orders are waiting.</p>${more}</main>\`;`;
const style = (menu) => `body{margin:0;font:16px sans-serif;display:flex;background:#fff} nav{display:flex;flex-direction:column;gap:14px;width:220px;height:420px;padding:20px;${menu}} main{padding:30px}`;
const check = async (name, run) => { await run(); console.log(`ok  ${name}`); };
let server; let browser;

try {
  mkdirSync(join(repo, 'src'), { recursive: true });
  git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com');
  write('.gitignore', 'node_modules\ndist\n.yarn/cache\n.yarn/install-state.gz\n');
  write('package.json', JSON.stringify({ name: 'shop', private: true, type: 'module', scripts: { build: 'vite build' }, devDependencies: { vite: '6.4.1' } }));
  write('vite.config.js', 'export default {}\n');
  write('index.html', '<!doctype html><title>Shop</title><div id="app"></div><script type="module" src="/src/main.js"></script>');
  lock[manager]();
  write('src/main.js', page('menu')); write('src/style.css', style('background:#123524;color:#fff'));
  commit('first shop', '2024-03-01T10:00:00+00:00');
  write('README.md', 'Only words'); commit('docs', '2024-03-02T10:00:00+00:00');
  write('src/main.js', 'import "./missing.css"'); commit('broken on purpose', '2024-03-03T10:00:00+00:00');
  write('src/main.js', page('side-menu')); write('src/style.css', style('background:#ffd6e0;color:#111'));
  commit('pink menu', '2024-03-04T10:00:00+00:00');
  write('src/main.js', page('side-menu', '<button>Ship all</button>')); write('src/style.css', style('background:#eef0ff;color:#111'));
  commit('calm menu and a button', '2024-03-05T10:00:00+00:00');

  const command = fileURLToPath(new URL('../bin/whopainted.js', import.meta.url));
  server = spawn(process.execPath, [command, repo, '--port', port], { stdio: ['ignore', 'pipe', 'inherit'] });
  let said = '';
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (text) => { said += text; if (said.includes('point at anything')) resolve(); });
    server.on('exit', () => reject(new Error(`It stopped:\n${said}`)));
  });
  await check('it opens every version, skips the broken one and says so', async () => {
    assert.match(said, /5 commits, 3 different pages, 3 usable/);
    assert.match(said, /1 left out: build: .*missing\.css/);
  });
  await check('the project itself is not touched', async () => assert.equal(git('status', '--short'), ''));
  await check('no code that came with the project’s yarn has run', async () => assert.equal(existsSync(trap), false));

  browser = await launch();
  const tab = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = []; tab.on('pageerror', (error) => errors.push(error.message));
  const note = (selector) => tab.locator(`whopainted-layer ${selector}`);
  await tab.goto(`http://127.0.0.1:${port}/`);
  await tab.locator('whopainted-layer[data-ready]').waitFor({ state: 'attached' });
  await check('the menu goes back through all its looks, by the right commits', async () => {
    await tab.mouse.move(120, 380); await tab.waitForTimeout(400);
    const said = async () => `${await note('.date').textContent()}: ${await note('.message').textContent()} ${await note('.unsure').textContent()}`.trim();
    for (const expected of ['5 March 2024: calm menu and a button', '4 March 2024: pink menu Or the commit just before it, which can’t be shown.', '1 March 2024: first shop', 'Not there yet: It was first added on 1 March 2024.']) {
      // A slow machine needs a moment to draw it.
      for (let tries = 0; tries < 40 && await said() !== expected; tries += 1) await tab.waitForTimeout(100);
      assert.equal(await said(), expected);
      await tab.keyboard.press('[');
    }
  });
  await check('the request names the commit and the files', async () => {
    const { elements } = await (await tab.request.get(`http://127.0.0.1:${port}/__wp/history.json`)).json();
    const menu = elements.find(({ today }) => today.tag === 'nav');
    const text = await (await tab.request.get(`http://127.0.0.1:${port}/__wp/requests/${menu.id}-0.txt`)).text();
    assert.match(text, /first shop/); assert.match(text, /- src\/main\.js/);
    assert.doesNotThrow(() => readFileSync(/^- then: (.+\.png)$/m.exec(text)[1]));
  });
  assert.deepEqual(errors, []);
  console.log('ok  no errors on the page');
} finally {
  await browser?.close();
  server?.removeAllListeners('exit'); server?.kill();
  rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  const home = join(homedir(), '.cache', 'whopainted');
  for (const part of ['captures', 'builds']) for (const name of (await import('node:fs')).readdirSync(join(home, part), { withFileTypes: true })) if (name.name.startsWith(basename(repo))) rmSync(join(home, part, name.name), { recursive: true, force: true, maxRetries: 3 });
}
