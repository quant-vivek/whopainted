import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.mjs': 'text/javascript', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };

/**
 * Serves a folder on this computer only. `routes` can answer a path before the folder does.
 * With `oneApp`, every address inside the app gives its one page, as apps with their own router expect.
 */
export function serveFolder(folder, { port = 0, routes = {}, oneApp = false } = {}) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let path = decodeURIComponent(url.pathname);
    if (oneApp && !extname(path) && !routes[path] && request.headers.accept?.includes('text/html')) {
      // A folder can have a page of its own, such as a demo that is shown in a frame.
      const own = path !== '/' && await stat(join(folder, normalize(path), 'index.html')).then((found) => found.isFile(), () => false);
      if (own && !path.endsWith('/')) { response.writeHead(302, { location: `${url.pathname}/${url.search}` }).end(); return; }
      if (!own) path = '/';
    }
    try {
      if (routes[path]) {
        const { type, body } = await routes[path](url);
        response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
        return;
      }
      const file = join(folder, normalize(path.endsWith('/') ? `${path}index.html` : path));
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch {
      response.writeHead(404).end('Not found');
    }
  });
  return new Promise((resolve, reject) => server.on('error', reject).listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}
