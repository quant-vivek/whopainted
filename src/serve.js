import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { inject } from './inject.js';
import { requestAbout } from './request.js';
import { serveFolder } from './server.js';
import { sameStart } from './same-start.js';
import { snapshotPage } from './snapshot.js';
import { steadyPage } from './steady.js';

const out = resolve(process.argv[2]);
const viewer = new URL('../viewer/', import.meta.url);
const history = JSON.parse(await readFile(join(out, 'history.json'), 'utf8'));
const { repo, details } = JSON.parse(await readFile(join(out, 'details.json'), 'utf8'));
const js = (body) => ({ type: 'text/javascript', body });

/** Shows the app in the middle of the window, at exactly the width it was captured at. */
function frameOf(view) {
  const wanted = decodeURIComponent(location.hash.slice(1));
  const frame = Object.assign(document.createElement('iframe'), { allow: 'clipboard-write', src: /^\/(?![/\\])/.test(wanted) ? wanted : '/' });
  const fit = () => {
    const scale = Math.min(1, innerWidth / view.width);
    frame.style.cssText = `border:0;display:block;width:${view.width}px;height:${innerHeight / scale}px;transform-origin:0 0;transform:translateX(${Math.max(0, (innerWidth - view.width) / 2)}px) scale(${scale})`;
  };
  fit();
  addEventListener('resize', fit);
  document.body.append(frame);
}

const routes = {
  '/': async () => {
    const page = await readFile(join(out, 'site', 'index.html'), 'utf8');
    return { type: 'text/html; charset=utf-8', body: inject(page, '<script src="/__wp/before.js"></script><script type="module" src="/__wp/rewind.js"></script>') };
  },
  '/__wp/frame.html': () => ({ type: 'text/html; charset=utf-8', body: `<!doctype html><title>whopainted</title><body style="margin:0;height:100vh;overflow:hidden;background:#dfe3ee"><script>(${frameOf})(${JSON.stringify(history.view)})</script>` }),
  '/__wp/history.json': () => ({ type: 'application/json', body: JSON.stringify(history) }),
  '/__wp/rewind.js': async () => js(await readFile(new URL('rewind.js', viewer))),
  '/__wp/track.js': async () => js(await readFile(new URL('track.js', import.meta.url))),
  '/__wp/snapshot.js': () => js(`export ${snapshotPage}`),
  '/__wp/before.js': () => js(`(${sameStart})(${JSON.stringify(history.view)}); (${steadyPage})();`),
};
for (const one of history.elements) {
  for (const [at, { picture }] of one.looks.entries()) {
    if (at < one.looks.length - 1) routes[`/__wp/requests/${one.id}-${at}.txt`] = async () => ({ type: 'text/plain; charset=utf-8', body: await requestAbout(one, at, { history, details, repo, pictureAt: (name) => join(out, 'looks', `${name}.png`) }) });
    routes[`/__wp/looks/${picture}.png`] = async () => ({ type: 'image/png', body: await readFile(join(out, 'looks', `${picture}.png`)) });
  }
}
const port = Number(process.env.PORT ?? 4848);
const { url } = await serveFolder(join(out, 'site'), { port, routes, oneApp: true }).catch((error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use already. Choose another one, for example --port ${port + 1}.` : error.message);
  process.exit(1);
});
console.log(`Open ${url}, point at anything and scroll.`);
