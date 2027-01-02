import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cp, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { launch } from './browser.js';
import { buildAll } from './build.js';
import { fontShelf, isFont } from './fonts.js';
import { clear, commits, filesAt, markUnsure, unpack } from './git.js';
import { looksTheSame, visiblePart } from './look.js';
import { pool } from './pool.js';
import { serveFolder } from './server.js';
import { snapshotPage } from './snapshot.js';
import { sameDay, steadyPage } from './steady.js';
import { supportOf } from './support.js';
import { sameNow, track } from './track.js';

const [repo, goal] = process.argv.slice(2, 4).map((path) => resolve(path));
const out = `${goal}.part`; // takes the place of the last capture only when this one is complete
const few = Number(process.argv[4]); // optional: try it on this many versions first
const WORKERS = 8;
export const VIEW = { width: Number(process.env.WHOPAINTED_WIDTH) || 1280, height: 900 }; // the public page needs other widths too
const MARGIN = 12;

const USUAL_TIME = new Date('2026-01-15T10:00:00');
const PARTLY = 0.7; // anything that covers more of the screen than this is the page, not a part of it

/** Ends what comes to an end, and stops what never does, such as a pulsing dot. Else each version shows another moment of it. */
const holdStill = () => { for (const one of document.getAnimations()) { try { one.finish(); } catch { one.cancel(); } } };

/** Waits until nothing moves any more: charts draw themselves, panels slide in. */
async function settled(page) {
  const places = () => page.evaluate(() => [...document.querySelectorAll('body *')].map((one) => { const box = one.getBoundingClientRect(); return `${box.x},${box.y},${box.width},${box.height},${getComputedStyle(one).opacity}`; }).join());
  await page.waitForTimeout(700);
  await page.evaluate(holdStill);
  let before = await places();
  for (let still = 0, tries = 0; still < 2 && tries < 25; tries += 1) {
    await page.waitForTimeout(200);
    await page.evaluate(holdStill);
    const now = await places();
    still = now === before ? still + 1 : 0;
    before = now;
  }
}

const cache = resolve(process.env.WHOPAINTED_CACHE ?? '.cache');
const font = fontShelf(join(cache, 'fonts'));

/** A frame whose address leads back to the page shows the page again, with that frame in it, and so on. Once is enough. */
const endless = (request) => request.resourceType() === 'document' && Boolean(request.frame().parentFrame()?.parentFrame());

/** Opens one version the same way every time: same size, time and random numbers, nothing from outside but fonts. */
async function open(browser, folder) {
  const site = await serveFolder(folder, { oneApp: true });
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, colorScheme: 'light' });
  await context.addInitScript(steadyPage);
  await context.addInitScript(sameDay, USUAL_TIME.getTime());
  await context.route('**/*', (route) => (endless(route.request()) ? route.abort() : route.request().url().startsWith(site.url) ? route.continue() : isFont(route.request().url()) ? font(route) : route.abort()));
  const page = await context.newPage();
  let styled = true;
  page.on('response', (response) => { if (response.request().resourceType() === 'stylesheet' && !response.ok()) styled = false; });
  const answer = await page.goto(`${site.url}/`, { waitUntil: 'load' });
  if (!answer.ok()) { await context.close(); site.close(); throw new Error('no page'); }
  await page.evaluate(() => document.fonts.ready);
  await settled(page);
  const elements = await page.evaluate(snapshotPage);
  return { page, elements, styled, close: async () => { await context.close(); site.close(); } };
}

/** Ends here, without a stack of code lines that only says something to me. */
const give = (why) => { console.error(`\n${why}`); process.exit(1); };

const started = Date.now();
const say = (text) => console.log(`${String(Math.round((Date.now() - started) / 1000)).padStart(4)}s  ${text}`);
const work = join(tmpdir(), `whopainted-${process.pid}`);
await clear(out);
await mkdir(join(out, 'looks'), { recursive: true });
const all = await commits(repo);
const steps = few ? all.filter((_, at) => at % Math.ceil(all.length / few) === 0 || at === all.length - 1) : all;
const support = supportOf(await filesAt(repo, steps.at(-1).sha));
if (support.why) give(support.why);
if (support.kind === 'vite') await buildAll(repo, steps, join(cache, basename(out, '.part')), say);
else await pool(steps, WORKERS, async (step) => { step.site = join(work, step.sha); await unpack(repo, step.sha, step.site); });

// Most commits do not touch the page. Those that lead to the same files as the one before are not steps.
const shown = steps.filter(({ site }) => site).filter((step, at, all) => step.site !== all[at - 1]?.site);
const browser = await launch();
await pool(shown, WORKERS, async (step) => {
  const opened = await open(browser, step.site).catch(() => null);
  // A version that lost its own stylesheet shows a mistake in the commit, not a design.
  step.elements = opened?.styled ? opened.elements : [];
  await opened?.close();
});
const versions = shown.filter((step) => step.elements.length > 0);
// A step that shows the same files as an earlier usable one is fine, it just adds nothing.
const fine = new Set(versions.map(({ site }) => site));
for (const step of steps) step.usable = fine.has(step.site);
markUnsure(steps);
const problems = new Map();
for (const { problem } of steps) if (problem) { const kind = problem.replace(/\/\S+\/|\d+(\.\d+)?m?s\b/g, '…').slice(0, 140); problems.set(kind, (problems.get(kind) ?? 0) + 1); }
say(`${steps.length} commits, ${shown.length} different pages, ${versions.length} usable`);
const reasons = [...problems].sort((a, b) => b[1] - a[1]);
for (const [problem, count] of reasons.slice(0, 5)) say(`  ${count} left out: ${problem}`);
if (reasons.length > 5) say(`  ${reasons.slice(5).reduce((sum, [, count]) => sum + count, 0)} more left out, for ${reasons.length - 5} other reasons`);

if (versions.length === 0) give('None of the versions could be shown. The lines above say why.');
if (versions.at(-1).sha !== shown.at(-1)?.sha || steps.at(-1).problem) say(`The newest commit could not be shown, so “today” is ${versions.at(-1).sha.slice(0, 7)} of ${versions.at(-1).date.slice(0, 10)}`);
if (versions.at(-1).elements.length < 8) say('There is very little on the home page. Does this app need a login, a server or settings to start? whopainted cannot give it those yet.');
const latest = versions.length - 1;
const isPart = ({ box }) => box[2] * box[3] < VIEW.width * VIEW.height * PARTLY;
const tracks = track(versions).filter(({ seen }) => seen.at(-1).at === latest && isPart(versions[latest].elements[seen.at(-1).index]));
say(`${tracks.length} elements followed`);

// A picture is only needed when something in the element could look different from the version before.
const signature = ({ elements }, index) => {
  const [x, y] = elements[index].box;
  const inside = [];
  for (let at = index; at < elements.length && (at === index || elements[at].parent >= index); at += 1) {
    const { tag, ownText, box, look, drawing, behind } = elements[at];
    if (at === index) inside.push(behind);
    inside.push([tag, ownText, drawing, ...[box[0] - x, box[1] - y, box[2], box[3]].map((value) => Math.round(value * 2) / 2), Object.values(look)]);
  }
  return createHash('sha1').update(JSON.stringify(inside)).digest('hex');
};
const needed = new Map();
const numbers = (colour) => colour.match(/\d+/g).map(Number);
const farApart = (one, other) => numbers(one).some((value, at) => Math.abs(value - numbers(other)[at]) > 24);
for (const one of tracks) {
  let before = null;
  one.candidates = one.seen.filter(({ at, index }) => { const now = signature(versions[at], index); const changed = now !== before; before = now; return changed; });
  // White text from a dark page cannot be read on today's light one, so it takes its background along.
  const now = versions[latest].elements[one.seen.at(-1).index].behind;
  for (const candidate of one.candidates) { const { behind, paper } = versions[candidate.at].elements[candidate.index]; candidate.paper = farApart(behind, now) ? paper : ''; }
  for (const candidate of one.candidates) needed.set(candidate.at, [...(needed.get(candidate.at) ?? []), candidate]);
}
say(`${[...needed.values()].flat().length} pictures to take in ${needed.size} versions`);
/** Runs inside the page: leaves one element visible. False when the element is no longer there. */
const showOnly = ({ index, dx, dy, paper }) => {
  const last = document.querySelector('.wp-show');
  last?.classList.remove('wp-show');
  last?.style.removeProperty('background-color');
  const element = document.querySelector(`[data-wp="${index}"]`);
  if (!element) return false;
  element.classList.add('wp-show');
  if (paper) element.style.setProperty('background-color', paper, 'important');
  const before = document.querySelector('.wp-moved');
  before?.style.removeProperty('translate');
  before?.classList.remove('wp-moved');
  if (dx === 0 && dy === 0) return true;
  // Moving the whole page would pull pinned parts, such as a sidebar, out of place.
  let pinned = element;
  while (pinned && getComputedStyle(pinned).position !== 'fixed') pinned = pinned.parentElement;
  const moved = pinned ?? document.documentElement;
  moved.classList.add('wp-moved');
  moved.style.translate = `${-dx}px ${-dy}px`;
  return true;
};
let missed = 0;
await pool([...needed], WORKERS, async ([at, wanted]) => {
  const { page, elements, close } = await open(browser, versions[at].site);
  const numbersFrom = (seen) => new Map([...sameNow(versions[at].elements, seen)].map(([now, then]) => [then, now]));
  let numberNow = numbersFrom(elements);
  // Show one element at a time on a transparent page, so it can be laid over today's page.
  const alone = await page.addStyleTag({ content: `*,*::before,*::after{visibility:hidden!important;transition:none!important}html,body{background:transparent!important}
    .wp-show,.wp-show::before,.wp-show::after,.wp-show *,.wp-show *::before,.wp-show *::after{visibility:visible!important}` });
  const [pageWidth, pageHeight] = await page.evaluate(() => [Math.max(innerWidth, document.documentElement.scrollWidth), Math.max(innerHeight, document.documentElement.scrollHeight)]);
  /** An app may replace an element at any moment, as charts do when they redraw. Then look for the new one. */
  const lookAgain = async () => {
    await alone.evaluate((style) => { style.disabled = true; });
    await settled(page);
    numberNow = numbersFrom(await page.evaluate(snapshotPage));
    await alone.evaluate((style) => { style.disabled = false; });
  };
  for (const candidate of wanted) {
    if (!numberNow.has(candidate.index)) continue;
    const [x, y, width, height] = versions[at].elements[candidate.index].box;
    const [column, row] = [Math.floor(x), Math.floor(y)];
    const left = Math.max(0, column - MARGIN); const top = Math.max(0, row - MARGIN);
    const clip = { x: left, y: top, width: Math.min(pageWidth, Math.ceil(x + width + MARGIN)) - left, height: Math.min(pageHeight, Math.ceil(y + height + MARGIN)) - top };
    // Some things wait outside the page, such as a link that only keyboard users see.
    if (clip.width <= MARGIN || clip.height <= MARGIN) continue;
    let picture = null;
    for (let tries = 0; tries < 3 && !picture; tries += 1) {
      if (tries > 0) await lookAgain();
      // Line the element up with whole pixels. Half a pixel of drift changes the picture, but not the design.
      if (!await page.evaluate(showOnly, { index: numberNow.get(candidate.index), dx: x - column, dy: y - row, paper: candidate.paper })) continue;
      picture = await page.screenshot({ clip, omitBackground: true, animations: 'disabled', fullPage: top + clip.height > VIEW.height || left + clip.width > VIEW.width });
      if (!await page.evaluate(() => document.querySelector('.wp-show') !== null)) picture = null;
    }
    if (!picture) { missed += 1; continue; }
    candidate.picture = createHash('sha1').update(picture).digest('hex').slice(0, 16);
    candidate.offset = [column - left, row - top]; candidate.size = [clip.width, clip.height];
    await writeFile(join(out, 'looks', `${candidate.picture}.png`), picture);
  }
  await close();
});
await browser.close();
say(missed ? `pictures taken, ${missed} could not be` : 'pictures taken');

const LABELS = { color: 'text colour', 'background-color': 'background', 'font-size': 'text size', 'font-family': 'font', 'font-weight': 'text weight', 'border-radius': 'corners', 'box-shadow': 'shadow', padding: 'padding', 'text-transform': 'letter case', 'text-align': 'alignment' };
/** The element and what is inside it, as the code of that time would mention it. */
const partsOf = ({ elements }, index) => {
  const parts = [];
  for (let at = index; at < elements.length && parts.length < 60 && (at === index || elements[at].parent >= index); at += 1) parts.push([elements[at].tag, elements[at].classes.filter((name) => !name.startsWith('wp-')).join(' '), elements[at].ownText]);
  return parts;
};
const details = {}; // only for the request to an agent, so the page does not have to load it
const history = tracks.map(({ id, candidates }) => {
  const looks = [];
  let last = null;
  for (const { at, index, picture, offset, size } of candidates) {
    if (!picture || picture === last) continue;
    last = picture;
    const ink = visiblePart(readFileSync(join(out, 'looks', `${picture}.png`)));
    if (!ink) continue;
    const element = versions[at].elements[index];
    if (looks.length > 0 && looksTheSame(looks.at(-1).seen, ink, looks.at(-1).element.text === element.text)) continue;
    const before = looks.at(-1)?.element;
    const changes = [];
    if (before) {
      if (before.text !== element.text) changes.push(before.ownText !== element.ownText && element.ownText ? `text: “${before.ownText.slice(0, 40)}” became “${element.ownText.slice(0, 40)}”` : 'content');
      const aboutText = (name) => name === 'color' || name.startsWith('font') || name.startsWith('text');
      for (const [name, label] of Object.entries(LABELS)) if ((element.ownText || !aboutText(name)) && before.look[name] !== element.look[name]) changes.push(['color', 'background-color', 'font-size'].includes(name) ? { label, from: before.look[name], to: element.look[name] } : label);
      if ((Math.abs(looks.at(-1).seen.box[2] - ink.box[2]) > 1 || Math.abs(looks.at(-1).seen.box[3] - ink.box[3]) > 1) && before.look['font-size'] === element.look['font-size']) changes.push('size');
    }
    // Line looks up by the element itself, unless it has no background of its own. Then only its text
    // is visible. A glow or shadow around it must not push it aside.
    const filled = ink.box[0] <= offset[0] + 1 && ink.box[1] <= offset[1] + 1 && ink.box[0] + ink.box[2] >= offset[0] + element.box[2] - 1 && ink.box[1] + ink.box[3] >= offset[1] + element.box[3] - 1;
    if (looks.length > 0) looks.at(-1).seen = { box: looks.at(-1).seen.box }; // the pixels are no longer needed
    looks.push({ picture, offset, size, ink: filled ? [...offset, element.box[2], element.box[3]] : ink.box, seen: ink, step: at, changes, element });
  }
  if (looks.length === 0) return null;
  const today = versions[latest].elements[tracks.find((one) => one.id === id).seen.at(-1).index];
  const { index, tag, classes, ownText, text, box } = today;
  const detailsOf = (step, element) => ({ parts: partsOf(versions[step], element.index), style: element.look, box: element.box, behind: element.behind });
  details[id] = { looks: looks.map(({ step, element }) => detailsOf(step, element)), today: detailsOf(latest, today) };
  return { id, today: { index, tag, id: today.id, classes, ownText, text, box }, name: today.id || today.classes.join(' ') || today.tag, looks: looks.map(({ element, seen, ...look }) => look) };
}).filter(Boolean);
await writeFile(join(out, 'history.json'), JSON.stringify({
  versions: versions.map(({ sha, date, author, message, unsure }) => ({ sha, date, author, message, unsure })), view: VIEW, elements: history,
}));
await writeFile(join(out, 'details.json'), JSON.stringify({ repo, details }));
await cp(versions[latest].site, join(out, 'site'), { recursive: true });
const used = new Set(history.flatMap(({ looks }) => looks.map(({ picture }) => `${picture}.png`)));
for (const name of await readdir(join(out, 'looks'))) if (!used.has(name)) await rm(join(out, 'looks', name));
await clear(work);
await clear(goal);
await rename(out, goal);
say(`${history.length} elements today, ${history.reduce((sum, one) => sum + one.looks.length, 0)} looks`);
