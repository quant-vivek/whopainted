/*
 * Web fonts are part of a design, so they are the one thing a captured page may fetch from outside.
 * Each file is fetched once and kept, so that every version gets the same letters.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
export const isFont = (url) => HOSTS.has(new URL(url).hostname);

export function fontShelf(folder) {
  const shelf = new Map();
  const fetchOnce = async (route, file) => {
    const kept = await readFile(file, 'utf8').then(JSON.parse, () => null);
    if (kept) return kept;
    const response = await route.fetch();
    const font = { status: response.status(), type: response.headers()['content-type'] ?? '', body: (await response.body()).toString('base64') };
    await mkdir(folder, { recursive: true });
    if (response.ok()) await writeFile(file, JSON.stringify(font));
    return font;
  };
  return async (route) => {
    const url = route.request().url();
    if (!shelf.has(url)) shelf.set(url, fetchOnce(route, join(folder, createHash('sha1').update(url).digest('hex'))));
    const font = await shelf.get(url).catch(() => null);
    if (!font) { shelf.delete(url); await route.abort(); return; }
    await route.fulfill({ status: font.status, contentType: font.type, headers: { 'access-control-allow-origin': '*' }, body: Buffer.from(font.body, 'base64') });
  };
}
