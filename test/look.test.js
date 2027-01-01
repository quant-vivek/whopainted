import assert from 'node:assert/strict';
import { test } from 'node:test';
import { looksTheSame } from '../src/look.js';

/** A box of one colour. `softTop` is how strong its first row is, as with a fraction of a pixel of drift. */
function box({ width = 100, height = 40, colour = [143, 122, 102], softTop = 255, mark = null } = {}) {
  const pixels = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const marked = mark && x >= mark[0] && x < mark[0] + 12 && y >= mark[1] && y < mark[1] + 12;
      pixels.set([...(marked ? [255, 255, 255] : colour), y === 0 ? softTop : 255], (y * width + x) * 4);
    }
  }
  return { width, height, pixels };
}

test('a blurred edge is not a change', () => assert.equal(looksTheSame(box(), box({ height: 41, softTop: 120 })), true));
test('another colour is a change', () => assert.equal(looksTheSame(box(), box({ colour: [36, 56, 255] })), false));
test('another size is a change', () => assert.equal(looksTheSame(box(), box({ width: 120 })), false));
test('text that moved inside its box is a change', () => assert.equal(looksTheSame(box({ mark: [40, 10] }), box({ mark: [40, 16] })), false));
test('a small change in a big picture is a change', () => {
  const big = { width: 520, height: 700 };
  const badge = box(big); for (let y = 100; y < 130; y += 1) for (let x = 200; x < 240; x += 1) badge.pixels.set([255, 255, 255, 255], (y * 520 + x) * 4);
  assert.equal(looksTheSame(box(big), badge), false);
});
test('lines that moved by a pixel in a big picture are not a change', () => {
  const big = { width: 520, height: 700 };
  const lines = (by) => { const one = box(big); for (let line = 0; line < 12; line += 1) for (let y = 100; y < 140; y += 1) for (let x = 0; x < 6; x += 1) one.pixels.set([255, 255, 255, 255], (y * 520 + 100 + line * 14 + x + by) * 4); return one; };
  assert.equal(looksTheSame(lines(0), lines(2)), true);
});
test('a new line of thin text in a big picture is a change, when the words changed too', () => {
  const big = { width: 520, height: 700 };
  const item = box(big); for (let line = 0; line < 8; line += 1) for (let y = 100; y < 120; y += 1) item.pixels.set(Array(16).fill(255), (y * 520 + 100 + line * 14) * 4);
  assert.equal(looksTheSame(box(big), item, false), false);
  assert.equal(looksTheSame(box(big), box(big), false), true);
});
test('another pale background is a change, a rounding of the same one is not', () => {
  assert.equal(looksTheSame(box({ colour: [255, 214, 224] }), box({ colour: [238, 240, 255] })), false);
  assert.equal(looksTheSame(box({ colour: [248, 250, 252] }), box({ colour: [246, 249, 252] })), true);
});
