// Drives the demo with a real pointer and wheel. Run with `node test/rewind.browser.js [folder for pictures]`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const shots = process.argv[2];
const server = spawn('node', ['src/serve.js', 'out/2048'], { env: { ...process.env, PORT: '4849' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.once('data', resolve));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
const problems = [];
page.on('pageerror', (error) => problems.push(error.message));
const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const ui = (selector) => page.locator(`whopainted-layer ${selector}`);
const centre = async (selector) => { const box = await page.locator(selector).first().boundingBox(); return [box.x + box.width / 2, box.y + box.height / 2]; };
// The browser reports half the distance on a screen with two pixels per point.
const WHEEL = 140;
const back = async (steps) => { for (let i = 0; i < Math.abs(steps); i += 1) { await page.mouse.wheel(0, steps > 0 ? WHEEL : -WHEEL); await page.waitForTimeout(40); } await page.waitForTimeout(700); };
const hidden = (selector) => page.locator(selector).first().evaluate((node) => getComputedStyle(node).visibility === 'hidden');
const check = async (name, run) => { await run(); console.log(`ok  ${name}`); };
try {
  await page.goto('http://127.0.0.1:4849/');
  await page.locator('whopainted-layer[data-ready]').waitFor({ state: 'attached' });
  await shot('0-start');

  await check('pointing at the score shows its latest change without touching it', async () => {
    await page.mouse.move(...await centre('.score-container'));
    await page.waitForTimeout(300);
    assert.equal(await ui('.date').textContent(), '9 March 2014');
    assert.equal(await ui('.message').textContent(), 'increase padding on score');
    assert.equal(await hidden('.score-container'), false);
    await shot('1-score-today');
  });
  await check('scrolling back shows the first score box, and only that changes', async () => {
    const scroll = await page.evaluate(() => scrollY);
    await back(2);
    assert.equal(await ui('.date').textContent(), '9 March 2014');
    assert.equal(await ui('.message').textContent(), 'add score and endgame');
    assert.equal(await hidden('.score-container'), true);
    assert.equal(await hidden('.best-container'), false);
    assert.equal(await page.evaluate(() => scrollY), scroll);
    await shot('2-score-first');
  });
  await check('one step further it was not there yet', async () => {
    await back(1);
    assert.equal(await ui('.date').textContent(), 'Not there yet');
    await shot('3-score-unborn');
  });
  await check('moving away brings today back', async () => {
    await page.mouse.move(1200, 120);
    await page.waitForTimeout(700);
    assert.equal(await hidden('.score-container'), false);
    assert.equal(await ui('.stage img').count(), 0);
  });
  await check('the board goes back to when the tile colours were invented', async () => {
    const box = await page.locator('.game-container').boundingBox();
    await page.mouse.move(box.x + 60, box.y + 60);
    await page.waitForTimeout(200);
    for (let i = 1; i <= 7; i += 1) { await back(1); await shot(`4-board-${i}`); }
    assert.equal(await ui('.date').textContent(), '5 March 2014');
    assert.equal(await hidden('.game-container'), true);
  });
  await check('scrolling back and forth fast never leaves the board blank', async () => {
    await back(-3); // the middle of its history, away from both ends
    const blanks = await page.evaluate(async () => {
      const stage = document.querySelector('whopainted-layer').shadowRoot.querySelector('.stage');
      let count = 0; let frames = 0;
      await new Promise((resolve) => {
        const look = () => {
          const total = [...stage.children].reduce((sum, image) => sum + (image.complete && image.naturalWidth > 0 ? Number(image.style.opacity) : 0), 0);
          if (stage.children.length > 0 && total < 0.98) count += 1;
          frames += 1;
          if (frames < 70) { if (frames % 3 === 0) dispatchEvent(new WheelEvent('wheel', { deltaY: frames % 36 < 18 ? -20 : 20, cancelable: true })); requestAnimationFrame(look); } else resolve();
        };
        requestAnimationFrame(look);
      });
      return count;
    });
    assert.equal(blanks, 0);
  });
  await check('halfway between two looks it blends', async () => {
    await page.mouse.move(1200, 120); await page.waitForTimeout(600);
    await page.mouse.move(...await centre('.score-container')); await page.waitForTimeout(200);
    await page.mouse.wheel(0, 210); await page.waitForTimeout(70); await shot('5-score-moving');
    const visible = await ui('.stage img').evaluateAll((all) => all.filter((one) => Number(one.style.opacity) > 0).length);
    assert.equal(visible, 2);
  });
  await check('after switching off, the page scrolls and plays as normal', async () => {
    await page.mouse.move(1200, 120); await page.waitForTimeout(500);
    await ui('.switch').click();
    await page.mouse.move(640, 500); await page.mouse.wheel(0, 200); await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => scrollY) > 0);
    const tiles = () => page.locator('.tile').evaluateAll((all) => all.map((one) => one.className).sort().join());
    const start = await tiles(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(400);
    assert.notEqual(await tiles(), start);
  });
  assert.deepEqual(problems, []);
  console.log('ok  no errors on the page');
} finally {
  await browser.close(); server.kill();
}
