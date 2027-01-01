// Makes a captured React app into plain files for a public page, where no server of ours runs.
// Usage: node tools/export.js <capture> <folder> <address of that folder> [address of the app's repository]
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { buildAt } from '../src/build.js';
import { inject } from '../src/inject.js';
import { pool } from '../src/pool.js';
import { requestAbout } from '../src/request.js';
import { sameStart } from '../src/same-start.js';
import { snapshotPage } from '../src/snapshot.js';
import { steadyPage } from '../src/steady.js';

const [from, to] = process.argv.slice(2, 4).map((path) => resolve(path));
const address = new URL(process.argv[4]);
const repository = process.argv[5];
const history = JSON.parse(await readFile(join(from, 'history.json'), 'utf8'));
const { repo, details } = JSON.parse(await readFile(join(from, 'details.json'), 'utf8'));
const ours = join(to, '__wp');

await rm(to, { recursive: true, force: true });
await buildAt(repo, history.versions.at(-1).sha, resolve('.cache', basename(from)), address.pathname, to);
await mkdir(join(ours, 'looks'), { recursive: true });
await mkdir(join(ours, 'requests'));

const page = await readFile(join(to, 'index.html'), 'utf8');
await writeFile(join(to, 'index.html'), inject(page, `<meta name="robots" content="noindex"><script src="${address.pathname}__wp/before.js"></script><script type="module" src="${address.pathname}__wp/rewind.js"></script>`));
await writeFile(join(ours, 'before.js'), `(${sameStart})(${JSON.stringify(history.view)}, '/'); (${steadyPage})();`);
await writeFile(join(ours, 'snapshot.js'), `export ${snapshotPage}`);
await cp(new URL('../src/track.js', import.meta.url), join(ours, 'track.js'));
await cp(new URL('../viewer/rewind.js', import.meta.url), join(ours, 'rewind.js'));
await writeFile(join(ours, 'history.json'), JSON.stringify({ ...history, pictures: 'webp' }));

// PNG is right for comparing looks. For showing them, WebP is a fraction of the size.
const browser = await chromium.launch();
const pages = await Promise.all(Array.from({ length: 6 }, () => browser.newPage()));
await pool(await readdir(join(from, 'looks')), pages.length, async (name) => {
  const converter = pages.pop();
  const webp = await converter.evaluate(async (png) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/webp', 0.9).split(',')[1];
  }, await readFile(join(from, 'looks', name), 'base64'));
  await writeFile(join(ours, 'looks', name.replace('.png', '.webp')), webp, 'base64');
  pages.push(converter);
});
await browser.close();
const requests = history.elements.flatMap((one) => one.looks.slice(0, -1).map((_, at) => ({ one, at })));
await pool(requests, 6, async ({ one, at }) => {
  const text = await requestAbout(one, at, { history, details, repo, repository, pictureAt: (name) => new URL(`__wp/looks/${name}.webp`, address).href });
  await writeFile(join(ours, 'requests', `${one.id}-${at}.txt`), text);
});
console.log(`${requests.length} requests and ${(await readdir(join(ours, 'looks'))).length} pictures in ${to}`);
