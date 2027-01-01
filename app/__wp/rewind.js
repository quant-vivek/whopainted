/*
 * Scroll any part of the page back through its own history.
 *
 * The page underneath is the real, live one. Only the element under the pointer is hidden, and its
 * past looks are laid over the exact place where it was.
 */
import { snapshotPage } from './snapshot.js';
import { sameNow } from './track.js';

const STEP = 70; // wheel distance for one look
const NOTE = 282; // width of the note
const GAP = 26;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const near = (path) => new URL(path, import.meta.url).href; // works at any address, also in a folder of a site
const history = await (await fetch(near('history.json'))).json();
await document.fonts.ready;
await new Promise((resolve) => { setTimeout(resolve, 950); });

const today = history.elements.map((one) => one.today);
const byNumber = new Map(history.elements.map((one) => [one.today.index, one]));
const historyOf = new WeakMap(); // live element → its history

/** Finds out which live element is which captured one. An app can throw elements away and make new ones at any time. */
function recognise() {
  const live = snapshotPage();
  const found = sameNow(today, live);
  for (const node of document.querySelectorAll('[data-wp]')) {
    const captured = found.get(Number(node.getAttribute('data-wp')));
    if (captured === undefined) historyOf.delete(node); else historyOf.set(node, byNumber.get(captured));
  }
}
recognise();
const pictures = new Map(); // picture → a promise of its image, ready to be drawn
/** A picture that is still being decoded shows as a blank flash, so it is only used once it is ready. */
function pictureOf({ picture }) {
  if (!pictures.has(picture)) {
    const image = new Image();
    image.src = near(`looks/${picture}.${history.pictures ?? 'png'}`);
    pictures.set(picture, image.decode().then(() => image, () => image));
  }
  return pictures.get(picture);
}

const host = document.createElement('whopainted-layer');
const root = host.attachShadow({ mode: 'open' });
root.innerHTML = `
<style>
  :host { all: initial; --ink: #17203d; --soft: #59648a; --line: #cbd3ee; --blue: #2438ff; --paper: #ffffff;
    font: 500 14px/1.4 "Avenir Next", "Segoe UI", system-ui, sans-serif; color: var(--ink); }
  .layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; overflow: hidden; }
  .frame { position: absolute; border: 1.5px solid var(--blue); border-radius: 3px; opacity: 0; transition: opacity .12s; }
  .frame.on { opacity: 1; } .frame.unborn { border-style: dashed; }
  .line { position: absolute; height: 1.5px; background: var(--blue); opacity: 0; transition: opacity .12s; } .line.on { opacity: 1; }
  .stage { position: absolute; isolation: isolate; }
  .stage img { position: absolute; transform-origin: 0 0; left: 0; top: 0; mix-blend-mode: plus-lighter; max-width: none; }
  .tag { position: absolute; width: 236px; background: var(--paper); border-radius: 4px; padding: 14px 16px 14px 30px; opacity: 0; transition: opacity .12s;
    box-shadow: 0 1px 1px rgb(23 32 61 / .1), 0 10px 28px rgb(23 32 61 / .2); }
  .tag.on { opacity: 1; }
  .date { font-size: 21px; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; }
  .message { margin-top: 6px; } .who, .unsure { color: var(--soft); } .unsure { font-size: 13px; margin-top: 4px; } .unsure:empty { display: none; }
  .changes { margin: 9px 0 0; padding: 9px 0 0; border-top: 1px solid var(--line); list-style: none; color: var(--soft); font-size: 13px; }
  .changes:empty { display: none; }
  .changes li { display: flex; align-items: center; gap: 6px; } .changes li + li { margin-top: 3px; }
  .chip { width: 13px; height: 13px; border-radius: 50%; border: 1px solid rgb(23 32 61 / .2); flex: none; }
  .ruler { position: absolute; left: 12px; top: 14px; bottom: 14px; width: 8px; }
  .ruler i { position: absolute; left: 0; width: 5px; height: 1.5px; background: #aeb9e2; }
  .ruler b { position: absolute; left: -12px; width: 20px; height: 3px; margin-top: -1px; background: var(--blue); }
  .bring { display: none; width: 100%; margin-top: 12px; padding: 9px 12px; font: inherit; font-weight: 600; text-align: left; color: #fff; background: var(--blue); border: 0; border-radius: 4px; cursor: pointer; }
  .tag.past.on { pointer-events: auto; } .tag.past .bring { display: block; } .bring:hover { background: #1526d6; } .bring.done { background: #0b7a4b; }
  .bring:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }
  .text { display: none; box-sizing: border-box; width: 100%; height: 120px; margin-top: 8px; font: 12px/1.4 ui-monospace, monospace; color: var(--ink); border: 1px solid var(--line); border-radius: 4px; } .text.on { display: block; }
  .switch { position: fixed; right: 26px; bottom: 26px; z-index: 2147483647; font: inherit; font-size: 15px; color: #fff; background: var(--ink);
    border: 0; border-radius: 4px; padding: 11px 18px; cursor: pointer; }
  .switch:focus-visible { outline: 3px solid var(--blue); outline-offset: 3px; }
  .switch.off { background: var(--paper); color: var(--ink); box-shadow: inset 0 0 0 1.5px var(--ink); }
</style>
<div class="layer" aria-hidden="true"><div class="stage"></div><div class="frame"></div><div class="line"></div>
  <div class="tag"><div class="ruler"></div><div class="date"></div><div class="message"></div><div class="who"></div><div class="unsure"></div><ul class="changes"></ul><button class="bring" type="button"></button><textarea class="text" readonly aria-label="Request for your coding agent"></textarea></div></div>
<button class="switch" type="button"></button>`;
document.documentElement.append(host);
const $ = (name) => root.querySelector(name);
const [stage, frame, line, tag, ruler, button, bring, text] = ['.stage', '.frame', '.line', '.tag', '.ruler', '.switch', '.bring', '.text'].map($);

let on = true;
let active = null; // { node, looks, anchor, home, place, goal, leaving }
let settle = 0;
let wider = 0; // how many parts further out than the one under the pointer
let pointedAt = null;

function setOn(value) {
  on = value;
  button.textContent = on ? 'Point at anything and scroll' : 'Start rewinding';
  button.classList.toggle('off', !on);
  button.setAttribute('aria-pressed', String(on));
  if (!on) release(true);
}

const size = (box) => box.width * box.height;
const tooBig = (box) => size(box) > innerWidth * innerHeight * 0.7; // the whole page is not a part of the page

/** The next part around this one that is clearly bigger, if it has a history. */
function around(node) {
  const inner = size(node.getBoundingClientRect());
  for (let up = node.parentElement; up && !tooBig(up.getBoundingClientRect()); up = up.parentElement) {
    if (historyOf.has(up) && size(up.getBoundingClientRect()) > inner * 1.25) return up;
  }
  return null;
}

/** The thing a person would say they are pointing at. */
function pick(x, y) {
  let node = document.elementFromPoint(x, y)?.closest?.('[data-wp]');
  const known = (one) => historyOf.get(one);
  while (node && !known(node)) node = node.parentElement?.closest('[data-wp]');
  if (!node) return null;
  const first = node;
  for (let up = node; up; up = up.parentElement?.closest('[data-wp]')) {
    const box = up.getBoundingClientRect();
    if (tooBig(box)) break;
    if (!known(up)) continue;
    const inner = node.getBoundingClientRect();
    const sameSpot = size(inner) > size(box) * 0.8;
    if (known(up).looks.length > known(node).looks.length && (known(node).looks.length < 2 || sameSpot)) node = up;
  }
  return node ?? first;
}

/** Which side of its surroundings the element sticks to, so that it grows from there. */
function anchorOf(node) {
  const box = node.getBoundingClientRect();
  const around = (node.parentElement ?? document.body).getBoundingClientRect();
  const left = box.left - around.left; const right = around.right - box.right;
  if (Math.abs(left - right) < 10) return getComputedStyle(node).textAlign === 'center' || left > 10 ? 0.5 : 0;
  return left < right ? 0 : 1;
}

/** Where the note hides the least: next to the element, or next to the page's own content. */
function notePlace(node) {
  const box = node.getBoundingClientRect();
  let page = box;
  for (let up = node; up && up !== document.body; up = up.parentElement) page = up.getBoundingClientRect();
  const hides = (left) => {
    if (left < 12 || left + NOTE > innerWidth - 12) return Infinity;
    let count = 0;
    for (const x of [8, 95, 185, 274]) {
      for (const y of [4, 60, 120]) {
        const under = document.elementFromPoint(left + x, box.top + y)?.closest('[data-wp]');
        if (under && under.getBoundingClientRect().height < innerHeight * 0.85) count += 1;
      }
    }
    return count;
  };
  const places = [box.right + GAP, box.left - GAP - NOTE, page.right + GAP, page.left - GAP - NOTE]
    .map((left) => ({ left, cost: hides(left) * 1000 + Math.abs(left + NOTE / 2 - (box.left + box.width / 2)) }));
  return places.sort((one, other) => one.cost - other.cost)[0].left;
}

function take(node) {
  if (active?.node === node) { active.leaving = false; return; }
  release(true);
  const { looks } = historyOf.get(node);
  active = { node, looks: [...looks].reverse(), anchor: anchorOf(node), note: Number.isFinite(notePlace(node)) ? notePlace(node) : 12, place: 0, goal: 0, leaving: false, ready: false };
  const mine = active;
  // All looks stay on the stage, so that fast scrolling never has to wait for one.
  stage.replaceChildren();
  Promise.all(mine.looks.map(pictureOf)).then((images) => {
    if (active !== mine) return;
    stage.replaceChildren(...images.map((image) => Object.assign(image.cloneNode(), { style: 'opacity:0' })));
    mine.ready = true;
  });
  const count = active.looks.length;
  ruler.replaceChildren(...active.looks.map((_, at) => Object.assign(document.createElement('i'), { style: `top:${count > 1 ? (at / (count - 1)) * 100 : 0}%` })), document.createElement('b'));
}

function release(atOnce) {
  if (!active) return;
  if (!atOnce && active.place > 0.02) { active.leaving = true; active.goal = 0; return; }
  active.node.style.removeProperty('visibility');
  stage.replaceChildren(); frame.classList.remove('on'); line.classList.remove('on'); tag.classList.remove('on');
  active = null;
}

const format = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** The date where the author was, not where the reader is. */
const dayOf = (version) => format.format(new Date(version.date.slice(0, 10)));
function describe(at) {
  const { looks } = active;
  const born = looks.at(-1);
  const gone = at >= looks.length;
  const look = looks[Math.min(at, looks.length - 1)];
  const version = history.versions[look.step];
  tag.classList.toggle('past', at > 0 && !gone);
  bring.textContent = 'Bring this back';
  bring.classList.remove('done');
  text.classList.remove('on');
  $('.date').textContent = gone ? 'Not there yet' : dayOf(version);
  $('.message').textContent = gone ? `It was first added on ${dayOf(history.versions[born.step])}.` : looks.length === 1 ? 'Hasn’t changed since.' : version.message;
  $('.who').textContent = gone ? '' : version.author;
  const { unsure } = version;
  $('.unsure').textContent = gone || !unsure ? '' : `Or ${unsure === 1 ? 'the commit' : `one of the ${unsure} commits`} just before it, which can’t be shown.`;
  $('.changes').replaceChildren(...(gone ? [] : look.changes.filter((change) => change !== 'content').slice(0, 4)).map((change) => {
    const item = document.createElement('li');
    if (typeof change === 'string') { item.textContent = change[0].toUpperCase() + change.slice(1); return item; }
    item.append(change.label[0].toUpperCase() + change.label.slice(1));
    for (const value of [change.from, change.to]) {
      if (change.label === 'text size') { item.append(` ${value}`); continue; }
      item.append(Object.assign(document.createElement('span'), { className: 'chip', style: `background:${value}`, title: value }));
    }
    return item;
  }));
}

const mix = (a, b, t) => a + (b - a) * t;
function draw() {
  const { node, looks, anchor, place } = active;
  const live = node.getBoundingClientRect();
  const today = looks[0];
  // Where the visible part of today's element is on the screen.
  const home = { x: live.left - today.offset[0] + today.ink[0], y: live.top - today.offset[1] + today.ink[1], w: today.ink[2], h: today.ink[3] };
  const at = Math.min(Math.floor(place), looks.length - 1);
  const t = Math.min(1, place - at);
  const from = looks[at]; const to = looks[at + 1];
  const w = to ? mix(from.ink[2], to.ink[2], t) : from.ink[2];
  const h = to ? mix(from.ink[3], to.ink[3], t) : from.ink[3];
  const x = home.x + (home.w - w) * anchor;
  const y = home.y;
  const moved = place > 0.001;
  node.style.setProperty('visibility', moved ? 'hidden' : 'visible', 'important');
  if (!moved) node.style.removeProperty('visibility');

  const strengthOf = (index) => (!moved ? 0 : index === at ? 1 - t : index === at + 1 ? t : 0);
  Object.assign(stage.style, { left: `${x}px`, top: `${y}px` });
  looks.forEach((look, index) => {
    const image = stage.children[index];
    if (!image) return;
    const strength = strengthOf(index);
    image.style.opacity = strength;
    if (strength === 0) return;
    const sx = w / look.ink[2]; const sy = h / look.ink[3];
    image.style.width = `${look.size[0]}px`; image.style.height = `${look.size[1]}px`;
    image.style.transform = `translate(${-look.ink[0] * sx}px, ${-look.ink[1] * sy}px) scale(${sx}, ${sy})`;
  });

  Object.assign(frame.style, { left: `${x - 8}px`, top: `${y - 8}px`, width: `${w + 13}px`, height: `${h + 13}px` });
  frame.classList.toggle('on', !active.leaving);
  const nearest = Math.round(active.goal);
  frame.classList.toggle('unborn', nearest >= looks.length);
  if (active.described !== nearest) { describe(nearest); active.described = nearest; }
  ruler.querySelector('b').style.top = `${looks.length > 1 ? Math.min(1, place / (looks.length - 1)) * 100 : 0}%`;
  const tall = tag.offsetHeight;
  Object.assign(tag.style, { left: `${Math.max(12, Math.min(active.note, innerWidth - NOTE - 12))}px`, top: `${Math.max(12, Math.min(home.y - 8, innerHeight - tall - 12))}px` });
  tag.classList.toggle('on', !active.leaving);
  const right = active.note > x;
  const [start, end] = right ? [x + w + 6, active.note] : [active.note + NOTE, x - 8];
  Object.assign(line.style, { left: `${start}px`, width: `${Math.max(0, end - start)}px`, top: `${y + Math.min(h / 2, 22)}px` });
  line.classList.toggle('on', !active.leaving);
}

let before = performance.now();
function frameLoop(now) {
  const passed = Math.min(50, now - before); before = now;
  if (active) {
    if (!active.node.isConnected) release(true);
    else {
      const gap = active.ready ? active.goal - active.place : 0; // today stays until its past has arrived
      const speed = active.leaving ? 90 : 75;
      active.place = calm || Math.abs(gap) < 0.002 ? active.goal : active.place + gap * (1 - Math.exp(-passed / speed));
      if (active.leaving && active.place < 0.02) release(true); else draw();
    }
  }
  requestAnimationFrame(frameLoop);
}
requestAnimationFrame(frameLoop);

function move(amount) {
  if (!active) return;
  active.leaving = false;
  active.goal = Math.max(0, Math.min(active.looks.length, active.goal + amount));
  clearTimeout(settle);
  settle = setTimeout(() => { if (active) active.goal = Math.round(active.goal); }, 110);
}

/** Copies what an agent needs to know to bring the look on the screen back. */
async function bringBack() {
  const at = Math.round(active?.goal ?? 0);
  if (!active || at < 1 || at >= active.looks.length) return;
  const { node, looks } = active;
  const answer = await fetch(near(`requests/${historyOf.get(node).id}-${looks.length - 1 - at}.txt`));
  if (!answer.ok) { bring.textContent = 'That did not work. Try again'; return; }
  text.value = await answer.text();
  const copied = await navigator.clipboard.writeText(text.value).then(() => true, () => false);
  if (active?.node !== node || Math.round(active.goal) !== at) return;
  bring.classList.toggle('done', copied);
  bring.textContent = copied ? 'Copied. Paste it to your agent' : 'Copy this text for your agent';
  text.classList.toggle('on', !copied);
  if (!copied) text.select();
}
bring.addEventListener('click', bringBack);

const GRACE = 300; // a hand on its way may pause or wobble for this long
const way = { distance: Infinity, closer: 0 };
/** Whether the pointer is on the note, or on its way there, even when that leads across other parts of the page. */
function towardsNote(x, y, now) {
  if (!tag.classList.contains('past')) return false;
  const note = tag.getBoundingClientRect();
  const distance = Math.hypot(Math.max(note.left - x, 0, x - note.right), Math.max(note.top - y, 0, y - note.bottom));
  if (distance < way.distance - 0.5) way.closer = now;
  way.distance = distance;
  return distance < 8 || now - way.closer < GRACE;
}

function widened() {
  let node = pointedAt;
  for (let i = 0; i < wider; i += 1) node = around(node) ?? node;
  return node;
}

function resize(by) {
  if (!on || !active || !pointedAt?.isConnected) return;
  if (by < 0) wider = Math.max(0, wider - 1); else if (around(widened())) wider += 1;
  take(widened());
}

let waiting = 0;
function pointAt(x, y, now) {
  clearTimeout(waiting);
  // While an element is in the past it may be smaller than today, so its place today still counts.
  if (active && active.goal > 0) {
    const box = active.node.getBoundingClientRect();
    if (towardsNote(x, y, now)) {
      // Stopped halfway, so it was not on its way after all.
      if (way.distance >= 8) waiting = setTimeout(() => pointAt(x, y, now + GRACE * 2), GRACE * 2);
      return undefined;
    }
    if (x > box.left - 6 && x < box.right + 6 && y > box.top - 6 && y < box.bottom + 6) return undefined;
  }
  const node = pick(x, y);
  if (node !== pointedAt) { pointedAt = node; wider = 0; }
  return node ? take(widened()) : release(false);
}
addEventListener('pointermove', (event) => {
  if (!on || event.composedPath().includes(button)) { clearTimeout(waiting); release(false); return; }
  pointAt(event.clientX, event.clientY, event.timeStamp);
}, { passive: true });
addEventListener('wheel', (event) => {
  if (!on || !active || event.ctrlKey) return;
  event.preventDefault();
  move(event.deltaY * (event.deltaMode === 1 ? 30 : 1) / STEP);
}, { passive: false });
const SHORTCUTS = {
  '[': () => move(1), ']': () => move(-1), '+': () => resize(1), '=': () => resize(1), '-': () => resize(-1), c: bringBack, Escape: () => setOn(false),
};
addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (!event.target.closest?.('input,textarea,select,[contenteditable]')) SHORTCUTS[event.key]?.();
});
button.addEventListener('click', () => setOn(!on));

let looking = 0;
function lookAgain() {
  clearTimeout(looking);
  looking = setTimeout(() => {
    if (active?.place > 0) return lookAgain(); // a hidden element would not be recognised
    return recognise();
  }, 250);
}
new MutationObserver(lookAgain).observe(document.body, { childList: true, subtree: true });

setOn(true);
host.dataset.ready = 'yes';

// The parts with most history arrive while nobody is waiting for them. The others come when they are pointed at.
const order = [...history.elements].sort((a, b) => b.looks.length - a.looks.length).flatMap((one) => one.looks).slice(0, 150);
for (let at = 0; at < order.length; at += 6) await Promise.all(order.slice(at, at + 6).map(pictureOf));
