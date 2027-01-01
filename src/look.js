import { PNG } from 'pngjs';

/**
 * The part of a picture that is not empty. The invisible box around an element does not count.
 * `box` is in page pixels, for pictures taken at two pixels per point.
 */
export function visiblePart(picture) {
  const { width, height, data } = PNG.sync.read(picture);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 24) {
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < 0) return null;
  const rows = [];
  for (let y = top; y <= bottom; y += 1) rows.push(data.subarray((y * width + left) * 4, (y * width + right + 1) * 4));
  return { box: [left / 2, top / 2, (right - left + 1) / 2, (bottom - top + 1) / 2], width: right - left + 1, height: bottom - top + 1, pixels: Buffer.concat(rows) };
}

const EDGE = 3; // where a fraction of a pixel of drift shows up as blur
const ROUNDING = 3; // both edges can each be rounded by most of a page pixel
const CLEARLY = 40;
const TINT = 8; // enough to see when a whole area changes together, such as a pale background
const PATCH = 60; // a solid patch this big is seen in any picture, however large. Text that moved by a pixel only leaves outlines

/**
 * Whether a person would call two looks the same. Blur from sub-pixel drift is not a change.
 * With other words in it, such as a new menu item, a few changed pixels are enough.
 */
export function looksTheSame(a, b, sameWords = true) {
  if (Math.abs(a.width - b.width) > ROUNDING || Math.abs(a.height - b.height) > ROUNDING) return false;
  const [width, height] = [Math.min(a.width, b.width), Math.min(a.height, b.height)];
  const apart = (i, j) => Math.max(...[0, 1, 2, 3].map((part) => Math.abs(a.pixels[i + part] - b.pixels[j + part])));
  let different = 0;
  let solid = 0;
  let tinted = 0;
  const changed = new Uint8Array(width * height);
  for (let y = EDGE; y < height - EDGE; y += 1) {
    for (let x = EDGE; x < width - EDGE; x += 1) {
      const i = (y * a.width + x) * 4;
      const distance = apart(i, (y * b.width + x) * 4);
      if (distance > TINT) tinted += 1;
      if (distance <= CLEARLY) continue;
      let nearby = false;
      for (let dy = -1; dy <= 1 && !nearby; dy += 1) {
        for (let dx = -1; dx <= 1 && !nearby; dx += 1) nearby = apart(i, ((y + dy) * b.width + x + dx) * 4) <= CLEARLY;
      }
      if (nearby) continue;
      different += 1;
      changed[y * width + x] = 1;
      // The middle of a three by three block that changed as a whole.
      const around = (dy) => changed[(y - dy) * width + x] + changed[(y - dy) * width + x - 1] + changed[(y - dy) * width + x - 2];
      if (around(0) + around(1) + around(2) === 9) solid += 1;
    }
  }
  if (tinted > width * height * 0.2) return false;
  if (!sameWords && different >= PATCH) return false;
  return different < width * height * 0.003 && solid < PATCH;
}
