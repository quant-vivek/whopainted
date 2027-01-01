// Films the running demo with a visible pointer. Usage: node tools/film.js <url> <video.mp4> [2048 | react | story] [folder with your own voice]
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { story } from './story.js';
import { narrate, speak } from './voice.js';

const [url, file, scene = '2048', own] = process.argv.slice(2);
const told = scene === 'story';
const folder = told ? await mkdtemp(join(tmpdir(), 'whopainted-film-')) : null;
const lines = told ? await speak(story, folder, { voice: process.env.VOICE, own }) : [];
const film = told ? join(folder, 'film.mp4') : file;
const SIZE = { width: 1280, height: 800 };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 });
await page.context().grantPermissions(['clipboard-write']);
await page.goto(url);
await page.locator('whopainted-layer[data-ready]').waitFor({ state: 'attached' });
await page.evaluate(() => {
  const pointer = document.createElement('div');
  pointer.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M5 2l14 11-6.4.9L16.5 21l-3 1.4-3.800-7.200L5 19.500z" fill="#17203d" stroke="#fff" stroke-width="1.600"/></svg>';
  Object.assign(pointer.style, { position: 'fixed', left: '0', top: '0', zIndex: '2147483647', pointerEvents: 'none' });
  document.documentElement.append(pointer);
  addEventListener('pointermove', (event) => { pointer.style.transform = `translate(${event.clientX - 6}px,${event.clientY - 3}px)`; }, true);
});

const camera = await page.context().newCDPSession(page);
const frames = [];
camera.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  frames.push({ at: metadata.timestamp, data: Buffer.from(data, 'base64') });
  await camera.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});

const wait = (ms) => page.waitForTimeout(ms);
let from = told ? [1140, 752] : [1060, 640]; // on the button, where nothing is pointed at yet
const glide = async (to, ms = 650) => {
  const steps = Math.round(ms / 16);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps; const ease = t * t * (3 - 2 * t);
    await page.mouse.move(from[0] + (to[0] - from[0]) * ease, from[1] + (to[1] - from[1]) * ease);
    await wait(8);
  }
  from = to;
};
const middle = async (selector, dx = 0, dy = 0) => { const box = await page.locator(selector).first().boundingBox(); return [box.x + box.width / 2 + dx, box.y + box.height / 2 + dy]; };
const scroll = async (looks, pause) => { for (let i = 0; i < Math.abs(looks); i += 1) { for (let part = 0; part < 7; part += 1) { await page.mouse.wheel(0, Math.sign(looks) * 20); await wait(14); } await wait(pause); } };

await page.mouse.move(...from);
await camera.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: SIZE.width * 2, maxHeight: SIZE.height * 2, everyNthFrame: 1 });
await wait(500);
const scenes = {
  2048: async () => {
    await glide(await middle('.game-container', -70, -60)); await wait(500);
    await scroll(8, 520); await wait(500);
    await scroll(-8, 90); await wait(600);
    await glide(await middle('.restart-button')); await wait(400);
    await scroll(2, 750); await wait(300); await scroll(-2, 200); await wait(300);
    await glide(await middle('.score-container')); await wait(400);
    await scroll(3, 600); await wait(700);
    await glide([1060, 600], 800); await wait(900);
  },
  react: async () => {
    const key = (name) => page.keyboard.press(name);
    await glide([205, 560]); await wait(500);
    await scroll(10, 150); await wait(500); await scroll(1, 1100); await scroll(13, 140); await wait(500); await scroll(3, 600); await wait(900);
    await scroll(-27, 25); await wait(600);
    await glide([700, 560]); await wait(250); await key('+'); await wait(600);
    await scroll(6, 330); await wait(900); await scroll(-6, 60); await wait(500);
    await glide(await middle('button:has-text("Download")')); await wait(300); await scroll(6, 420); await wait(800);
    await glide([1000, 20], 700); await wait(900);
  },
};

const PAUSE = 450;
const cues = [];
/** Says each line while its part of the demo plays, and waits for whichever takes longer. */
async function tell() {
  const note = (selector) => page.locator(`whopainted-layer ${selector}`);
  let place = 0;
  const to = async (goal, pause) => { while (place !== goal) { const step = Math.sign(goal - place); await scroll(step, pause); place += step; } };
  /** A flick of the wheel, all the way back to today. */
  const today = async () => { while (place > 0) { await page.mouse.wheel(0, -140); await wait(22); place -= 1; } await wait(400); };
  const count = () => note('.stage img').count();
  const until = async (date, pause) => { const most = await count(); while (!date.test(await note('.date').textContent())) { if (place >= most) throw new Error(`No look on ${date}`); await to(place + 1, pause); } };
  const tools = { wait, glide, middle, to, today, count, until, press: (name) => page.keyboard.press(name), click: async () => { await page.mouse.down(); await page.mouse.up(); } };
  for (const [at, { act }] of story.entries()) {
    const from = Date.now() / 1000;
    await Promise.all([act(tools), wait(lines[at].seconds * 1000)]);
    cues.push({ ...lines[at], from, to: from + lines[at].seconds + 0.3 });
    await wait(PAUSE);
  }
}
if (told) await tell(); else await scenes[scene]();
const end = Date.now() / 1000;
await camera.send('Page.stopScreencast');

// The browser sends frames only when something changes, so each one is held until the next.
const RATE = 30;
const length = Math.max(frames.at(-1).at, end) - frames[0].at;
const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(RATE), '-i', '-', '-vf', 'scale=1680:-2', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', film], { stdio: ['pipe', 'inherit', 'inherit'] });
let current = 0;
for (let tick = 0; tick <= length * RATE; tick += 1) {
  while (frames[current + 1] && frames[current + 1].at - frames[0].at <= tick / RATE) current += 1;
  if (!ffmpeg.stdin.write(frames[current].data)) await new Promise((resolve) => { ffmpeg.stdin.once('drain', resolve); });
}
ffmpeg.stdin.end();
await new Promise((resolve) => { ffmpeg.on('close', resolve); });
console.log(`${frames.length} frames, ${length.toFixed(1)}s, ${(frames.length / length).toFixed(0)} per second`);
if (told) {
  const start = frames[0].at;
  await narrate({ film, file, folder, browser, size: SIZE, cues: cues.map((cue) => ({ ...cue, from: cue.from - start, to: cue.to - start })) });
  await rm(folder, { recursive: true, force: true });
}
await browser.close();
