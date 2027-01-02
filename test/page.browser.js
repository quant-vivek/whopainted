// The public page, with a real mouse wheel, fingers and keys. Needs out/public, see CONTRIBUTING.md.
import assert from 'node:assert/strict';
import { mkdtemp, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { launch } from '../src/browser.js';
import { serveFolder } from '../src/server.js';

const folder = await mkdtemp(join(tmpdir(), 'whopainted-page-'));
await symlink(resolve('out/public'), join(folder, 'whopainted'), 'junction');
const { url, close } = await serveFolder(folder);
const browser = await launch();
const KNOWN = /\/avatars\//; // the demo app asks for pictures that its project does not have
const [FIRST, SECOND] = ['1 January 2027, 23:21', '2 January 2027, 00:30'];

async function open(size, { motion = false, ...more } = {}) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: motion ? 'no-preference' : 'reduce', permissions: ['clipboard-read', 'clipboard-write'], ...more });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('response', (answer) => { if (answer.status() >= 400 && !KNOWN.test(answer.url())) problems.push(`${answer.status()} ${answer.url()}`); });
  await page.goto(`${url}/whopainted/`);
  await page.waitForSelector('.time input');
  const said = (which = 0) => page.locator('.time output b').nth(which).textContent();
  const scrolled = () => page.evaluate(() => Math.round(scrollY));
  const pointAt = async (selector, dx = 60, dy = 40) => { const box = await page.locator(selector).first().boundingBox(); await page.mouse.move(box.x + dx, box.y + dy); await page.mouse.move(box.x + dx + 5, box.y + dy + 5); };
  return { page, problems, said, scrolled, pointAt, done: async () => { assert.deepEqual(problems, []); await context.close(); } };
}

const checks = {};
for (const size of [[900, 700], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]]) {
  checks[`the headline goes back at ${size[0]}`] = async () => {
    const { page, said, scrolled, pointAt, done } = await open(size);
    const below = () => page.locator('.app h2').evaluate((one) => one.getBoundingClientRect().top + scrollY);
    const place = await below();
    await pointAt('h1');
    const seen = [await said()];
    for (let step = 0; step < 3; step += 1) {
      await page.mouse.wheel(0, 100); await page.waitForTimeout(450);
      seen.push(await said());
      const edge = await page.locator('.layer').first().evaluate((one) => one.getBoundingClientRect().right);
      assert.ok(edge <= size[0], `the old headline ends at ${edge}`);
      const shown = await page.locator('.layer').first().locator('img').evaluateAll((all) => all.filter((one) => Number(one.style.opacity) === 1 && one.naturalWidth > 0).length);
      assert.equal(shown, step < 2 ? 1 : 0);
    }
    assert.deepEqual(seen, ['Today', SECOND, FIRST, 'Not there yet']);
    assert.equal(await scrolled(), 0);
    assert.equal(await below(), place, 'nothing around it moves');
    await page.waitForTimeout(700); await page.mouse.wheel(0, 200); await page.waitForTimeout(300);
    assert.ok(await scrolled() > 100, 'then the page scrolls on');
    await done();
  };
}
checks['a fast wheel is never trapped'] = async () => {
  const { page, scrolled, pointAt, done } = await open([1280, 800]);
  await pointAt('h1');
  const start = Date.now(); let free = 0;
  while (Date.now() - start < 5000 && !free) { await page.mouse.wheel(0, 120); await page.waitForTimeout(30); if (await scrolled() > 50) free = Date.now() - start; }
  assert.ok(free > 0 && free < 2500, `free after ${free} ms`);
  for (let at = 0; at < 60; at += 1) { await page.mouse.wheel(0, 120); await page.waitForTimeout(15); }
  const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  assert.ok(await scrolled() >= end - 2, 'reaches the end past the app and the sentence');
  for (let at = 0; at < 70; at += 1) { await page.mouse.wheel(0, -120); await page.waitForTimeout(15); }
  assert.equal(await scrolled(), 0, 'and comes back');
  await done();
  return `free after ${free} ms`;
};
checks['a resting pointer takes nothing'] = async () => {
  const { page, scrolled, said, done } = await open([1280, 800]);
  await page.mouse.move(300, 200);
  await page.mouse.wheel(0, 100); await page.waitForTimeout(250);
  assert.ok(await scrolled() > 50); assert.equal(await said(), 'Today');
  await done();
};
checks['leaving and Esc end it'] = async () => {
  const { page, said, pointAt, done } = await open([1280, 800]);
  await pointAt('h1'); await page.mouse.wheel(0, 100); await page.waitForTimeout(450);
  assert.equal(await said(), SECOND);
  await page.mouse.move(700, 30); await page.waitForTimeout(200); assert.equal(await said(), 'Today');
  await pointAt('h1'); await page.mouse.wheel(0, 100); await page.waitForTimeout(450); assert.equal(await said(), SECOND);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); assert.equal(await said(), 'Today');
  assert.equal(await page.locator('h1').evaluate((one) => getComputedStyle(one).opacity), '1');
  await done();
};
checks['the sentence goes back three times'] = async () => {
  const { page, said, pointAt, done } = await open([1280, 800]);
  await page.locator('[data-past=works]').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  await pointAt('[data-past=works]');
  const dates = [];
  for (let step = 0; step < 4; step += 1) { await page.mouse.wheel(0, 100); await page.waitForTimeout(450); dates.push(await said(1)); }
  assert.equal(dates.at(-1), 'Not there yet'); assert.equal(await said(0), 'Today');
  await done();
  return dates.join(', ');
};
checks['the app waits for a click, rewinds, and lets go'] = async () => {
  const { page, scrolled, pointAt, done } = await open([1280, 800]);
  await page.locator('.stage').scrollIntoViewIfNeeded();
  await page.waitForSelector('.cover:not([disabled])', { timeout: 30000 });
  const from = await scrolled();
  await pointAt('.stage', 200, 500); await page.mouse.wheel(0, 100); await page.waitForTimeout(250);
  assert.ok(await scrolled() > from + 50, 'the page scrolls over the covered app');
  await page.locator('.stage').evaluate((one) => one.scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
  const at = await scrolled();
  await page.locator('.cover').click(); await pointAt('.stage', 190, 600); await page.waitForTimeout(300);
  const date = () => page.frames()[1].evaluate(() => document.querySelector('whopainted-layer').shadowRoot.querySelector('.date').textContent);
  const today = await date();
  for (let step = 0; step < 6; step += 1) { await page.mouse.wheel(0, 70); await page.waitForTimeout(200); }
  const past = await date();
  assert.notEqual(past, today); assert.equal(await scrolled(), at, 'the page stays');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  assert.ok(!await page.locator('.stage').evaluate((one) => one.classList.contains('live')), 'Esc ends it');
  await page.mouse.wheel(0, 100); await page.waitForTimeout(250); assert.ok(await scrolled() > at + 50, 'then the page scrolls again');
  await page.locator('.stage').evaluate((one) => one.scrollIntoView({ block: 'start' })); await page.evaluate(() => scrollBy(0, -60)); await page.waitForTimeout(200);
  await page.locator('.cover').click({ position: { x: 300, y: 300 } }); await page.mouse.move(640, 10); await page.waitForTimeout(200);
  assert.ok(!await page.locator('.stage').evaluate((one) => one.classList.contains('live')), 'leaving ends it');
  await done();
  return `${today} to ${past}`;
};
checks['the app plays by itself'] = async () => {
  const { page, done } = await open([1280, 800]);
  await page.locator('.stage').scrollIntoViewIfNeeded();
  await page.locator('#play:not([disabled])').click({ timeout: 30000 });
  await page.waitForFunction(() => /2024/.test(document.querySelector('iframe').contentDocument.querySelector('whopainted-layer').shadowRoot.querySelector('.date').textContent), null, { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.stage').classList.contains('playing'), null, { timeout: 30000 });
  await done();
};
checks['the copy button copies'] = async () => {
  const { page, done } = await open([1280, 800]);
  await page.locator('#copy').click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'npx github:quant-vivek/whopainted --few 8');
  assert.equal(await page.locator('#copy').textContent(), 'Copied');
  await done();
};
checks['it shows itself once, and stops for a person'] = async () => {
  const { page, said, pointAt, done } = await open([1280, 800], { motion: true });
  await page.waitForFunction(() => /^2 Jan/.test(document.querySelector('.time output b').textContent), null, { timeout: 4000 });
  await page.waitForFunction(() => document.querySelector('.time output b').textContent === 'Today', null, { timeout: 6000 });
  await page.waitForTimeout(1500); assert.equal(await said(), 'Today');
  await page.reload(); await page.waitForSelector('.time input'); await pointAt('.lead'); await page.waitForTimeout(2500);
  assert.equal(await said(), 'Today');
  await done();
};
checks['all of the page is ready while the headline shows itself'] = async () => {
  const { page, pointAt, done } = await open([1440, 900], { motion: true });
  const place = () => page.locator('.run h2').evaluate((one) => Math.round(one.getBoundingClientRect().top + scrollY));
  const before = await place();
  await page.locator('#copy').evaluate((one) => one.click());
  await page.waitForFunction(() => document.querySelector('#copy').textContent !== 'Copy', null, { timeout: 500 });
  await pointAt('.lead'); await page.mouse.wheel(0, 700); await page.waitForTimeout(2000);
  assert.equal(await place(), before, 'nothing moves down later');
  await done();
};
checks['a hand elsewhere during the show brings today back'] = async () => {
  const { page, said, pointAt, done } = await open([1280, 800], { motion: true });
  const showing = () => page.waitForFunction(() => /^2 Jan/.test(document.querySelector('.time output b').textContent), null, { timeout: 4000 });
  await showing(); await pointAt('.lead'); await page.waitForTimeout(1600);
  assert.equal(await said(), 'Today');
  // On the headline itself it stays where it is, as that person is about to scroll it.
  await page.reload(); await showing(); await pointAt('h1'); await page.waitForTimeout(300);
  assert.match(await said(), /^2 Jan/);
  await done();
};
checks['no motion when nobody wants it'] = async () => {
  const { page, said, done } = await open([1280, 800]);
  await page.waitForTimeout(2600); assert.equal(await said(), 'Today');
  await done();
};
checks['keys alone are enough'] = async () => {
  const { page, said, done } = await open([1280, 800]);
  const stops = [];
  for (let at = 0; at < 3; at += 1) { await page.keyboard.press('Tab'); stops.push(await page.evaluate(() => `${document.activeElement.tagName} ${getComputedStyle(document.activeElement).outlineStyle}`)); }
  assert.deepEqual(stops.slice(0, 2), ['A solid', 'INPUT solid']);
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100);
  assert.equal(await said(), SECOND);
  assert.match(await page.locator('.time input').first().getAttribute('aria-valuetext'), /^2 January 2027, 00:30\. /);
  await done();
};
for (const size of [[320, 640], [390, 844], [820, 1180]]) {
  checks[`fingers at ${size[0]}`] = async () => {
    const { page, said, scrolled, done } = await open(size, { hasTouch: true, isMobile: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), size[0], 'no sideways scroll');
    const finger = await page.context().newCDPSession(page);
    const swipe = async (from, to) => {
      const at = (t) => [{ x: from[0] + (to[0] - from[0]) * t, y: from[1] + (to[1] - from[1]) * t }];
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
      for (let step = 1; step <= 10; step += 1) { await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(step / 10) }); await page.waitForTimeout(16); }
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(300);
    };
    await swipe([250, 100], [180, 102]); assert.equal(await said(), SECOND);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), size[0]);
    await swipe([180, 120], [182, 20]); assert.ok(await scrolled() > 40, 'up and down still scrolls');
    assert.ok(await page.locator('video').isVisible());
    assert.ok(!await page.locator('.stage').isVisible());
    await done();
  };
}

const only = process.argv[2];
const results = await Promise.all(Object.entries(checks).filter(([name]) => !only || name.includes(only)).map(async ([name, check]) => {
  try { const note = await check(); console.log(`ok    ${name}${note ? `: ${note}` : ''}`); return true; } catch (error) { console.log(`FAIL  ${name}\n      ${error.message.split('\n').slice(0, 6).join('\n      ')}`); return false; }
}));
await browser.close(); close();
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
