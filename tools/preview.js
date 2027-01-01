// Shows out/public on this computer under the same folder as online. Usage: node tools/preview.js [port]
import { serveFolder } from '../src/server.js';
import { mkdtemp, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const folder = await mkdtemp(join(tmpdir(), 'whopainted-preview-'));
await symlink(resolve('out/public'), join(folder, 'whopainted'), 'junction');
const { url } = await serveFolder(folder, { port: Number(process.argv[2] ?? 4880) });
console.log(`${url}/whopainted/`);
