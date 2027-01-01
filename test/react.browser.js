// Drives a captured React app (shadcn-admin) with a real pointer. Run with `node test/react.browser.js [folder]`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const server = spawn('node', ['src/serve.js', process.argv[2] ?? 'out/shadcn-admin'], { env: { ...process.env, PORT: '4852' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
const page = await context.newPage();
page.setDefaultTimeout(8000);
const problems = [];
page.on('pageerror', (error) => problems.push(error.message));
const ui = (selector) => page.locator(`whopainted-layer ${selector}`);
const looks = () => ui('.stage img').count();
const ready = (where) => where.locator('whopainted-layer[data-ready]').waitFor({ state: 'attached', timeout: 20000 });
const rest = async () => { await page.mouse.move(1000, 8); await page.waitForTimeout(500); };
const back = async (steps) => { for (let i = 0; i < steps; i += 1) { await page.mouse.wheel(0, 70); await page.waitForTimeout(40); } await page.waitForTimeout(600); };
const centre = async (locator) => { const box = await locator.first().boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
const check = async (name, run) => { await run(); console.log(`ok  ${name}`); };
const sidebar = page.locator('[data-slot="sidebar-content"]');
const download = page.getByRole('button', { name: 'Download' });
const hidden = (locator) => locator.first().evaluate((node) => getComputedStyle(node).visibility === 'hidden');

try {
  await page.goto('http://127.0.0.1:4852/');
  await ready(page);
  await check('the app starts in light mode, as captured, also on a computer in dark mode', async () => {
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), false);
  });
  await check('the sidebar goes back to another design while the page around it stays', async () => {
    await page.mouse.move(200, 620); await page.waitForTimeout(250);
    const count = await looks();
    assert.ok(count >= 4, `${count} looks`);
    await back(count - 1);
    assert.equal(await hidden(sidebar), true);
    assert.equal(await hidden(download), false);
    assert.match(await ui('.date').textContent(), /2024$/);
    await back(1);
    assert.equal(await ui('.date').textContent(), 'Not there yet');
  });
  await check('"Bring this back" can be reached with the pointer and copies a request for an agent', async () => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await rest();
    await page.mouse.move(200, 620); await page.waitForTimeout(250);
    const box = async (selector) => { const found = await ui(selector).boundingBox(); return [found.x + found.width / 2, found.y + found.height / 2]; };
    assert.equal(await ui('.bring').isVisible(), false); // nothing to bring back from today
    await page.keyboard.press('['); await page.waitForTimeout(100);
    while (await ui('.date').textContent() !== '19 April 2024') { await page.keyboard.press('['); await page.waitForTimeout(40); }
    await page.waitForTimeout(700);
    await page.mouse.move(...await box('.bring'), { steps: 25 });
    await page.waitForTimeout(300);
    assert.equal(await ui('.date').textContent(), '19 April 2024');
    await page.mouse.down(); await page.mouse.up();
    await page.waitForFunction(() => document.querySelector('whopainted-layer').shadowRoot.querySelector('.bring').classList.contains('done'));
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(text, /from commit b586f84/);
    assert.match(text, /changed by commit e8bf4b3.*one of the 4 commit/s);
    assert.match(text, /git show b586f84\w*:src\//);
    for (const [, file] of text.matchAll(/^- (?:then|today): (\/.*\.png)$/gm)) assert.ok(existsSync(file), file);
    assert.equal([...text.matchAll(/^- (?:then|today): \//gm)].length, 2);
    assert.doesNotMatch(text, /undefined|NaN/);
    if (process.env.SAVE) writeFileSync(process.env.SAVE, text);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  });
  await check('stopping halfway to the note lets go', async () => {
    await rest(); await page.mouse.move(200, 620); await page.waitForTimeout(250);
    await page.keyboard.press('['); await page.keyboard.press('['); await page.waitForTimeout(500);
    assert.equal(await hidden(sidebar), true);
    await page.mouse.move(420, 480, { steps: 8 });
    await page.waitForTimeout(1500);
    assert.equal(await hidden(sidebar), false);
    await page.mouse.move(200, 620); await page.waitForTimeout(250); await page.keyboard.press('['); await page.waitForTimeout(400);
  });
  await check('without access to the clipboard the text is shown instead', async () => {
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); });
    await page.keyboard.press('c');
    await ui('.text').waitFor();
    assert.match(await ui('.text').inputValue(), /^Bring back an earlier look/);
  });
  await check('+ takes the bigger part around it, - goes back', async () => {
    await rest();
    await page.mouse.move(...await centre(page.getByText('$45,231.89'))); await page.waitForTimeout(250);
    const width = () => ui('.frame').evaluate((node) => node.offsetWidth);
    const small = await width();
    await page.keyboard.press('+'); await page.keyboard.press('+'); await page.waitForTimeout(100);
    const big = await width();
    assert.ok(big > small * 1.3, `${small} → ${big}`);
    await page.keyboard.press('-'); await page.keyboard.press('-'); await page.waitForTimeout(100);
    assert.equal(await width(), small);
  });
  await check('on another page of the app the sidebar keeps its history, and new content gets none', async () => {
    await rest();
    await page.getByRole('link', { name: 'Tasks' }).first().click();
    await page.getByRole('heading', { name: 'Tasks' }).waitFor();
    await page.waitForTimeout(900);
    await rest();
    await page.mouse.move(200, 620); await page.waitForTimeout(250);
    assert.ok(await looks() >= 4);
    await rest();
    await page.mouse.move(...await centre(page.getByRole('heading', { name: 'Tasks' }))); await page.waitForTimeout(250);
    assert.equal(await looks(), 0);
  });
  await check('an address inside the app opens directly', async () => {
    await page.goto('http://127.0.0.1:4852/tasks'); await ready(page);
    await page.getByRole('heading', { name: 'Tasks' }).waitFor();
  });
  await check('in a wider window the page keeps the width it was captured at', async () => {
    await page.setViewportSize({ width: 1700, height: 900 });
    await page.goto('http://127.0.0.1:4852/');
    const frame = page.frameLocator('iframe');
    await ready(frame);
    assert.equal(await frame.locator('body').evaluate(() => innerWidth), 1280);
    await page.mouse.move(210 + 200, 620); await page.waitForTimeout(250);
    assert.ok(await frame.locator('whopainted-layer .stage img').count() >= 4);
  });
  assert.deepEqual(problems, []);
  console.log('ok  no errors on the page');
} finally {
  await browser.close(); server.kill();
}
