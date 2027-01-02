import { readFile, writeFile } from 'node:fs/promises';
import { launch } from '../src/browser.js';
import { pool } from '../src/pool.js';

/** PNG is right for comparing looks. For showing them, WebP is a fraction of the size. Takes `{ from, to }` paths. */
export async function toWebp(files) {
  const browser = await launch();
  const pages = await Promise.all(Array.from({ length: 6 }, () => browser.newPage()));
  await pool(files, pages.length, async ({ from, to }) => {
    const converter = pages.pop();
    const webp = await converter.evaluate(async (png) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp', 0.9).split(',')[1];
    }, await readFile(from, 'base64'));
    await writeFile(to, webp, 'base64');
    pages.push(converter);
  });
  await browser.close();
}
