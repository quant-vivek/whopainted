/* Says before any work starts whether a project can be shown, and if not, why, in words that help. */
const VITE = /^vite\.config\./;
const LOCKS = { npm: 'package-lock.json', pnpm: 'pnpm-lock.yaml' };
const OTHERS = [
  [/^next\.config\./, 'This is a Next.js project. whopainted only works with Vite and with plain HTML for now.'],
  [/^(svelte|nuxt|astro|remix|angular|gatsby)[.-]config\.|^angular\.json$/, 'This project is built with something other than plain Vite, and whopainted cannot build that yet.'],
];

/** `kind` is how the newest version can be shown: 'vite' or 'plain'. Otherwise `why` says what is in the way. */
export function supportOf(files) {
  const paths = files.map(({ path }) => path);
  const has = (test) => paths.some((path) => (typeof test === 'string' ? path === test : test.test(path)));
  for (const [test, why] of OTHERS) if (has(test)) return { why };
  if (has(VITE)) {
    if (Object.values(LOCKS).some((lock) => has(lock))) return { kind: 'vite' };
    if (has('yarn.lock')) return { why: 'This project uses yarn. whopainted needs a package-lock.json (npm) or a pnpm-lock.yaml (pnpm) to know which packages old versions used.' };
    if (has(/^bun\.lockb?$/)) return { why: 'This project uses bun. whopainted needs a package-lock.json (npm) or a pnpm-lock.yaml (pnpm) to know which packages old versions used.' };
    return { why: 'There is no package-lock.json or pnpm-lock.yaml in this project, so nobody can tell which packages its old versions used.' };
  }
  const inner = paths.find((path) => /(^|\/)vite\.config\.[^/]+$/.test(path) && !/(^|\/)(node_modules|test|tests|examples?|fixtures|playground)\//.test(path));
  if (inner) return { why: `The app is in a folder of a bigger project (${inner.slice(0, inner.lastIndexOf('/'))}). whopainted only works when vite.config is at the top of the repository for now.` };
  if (has('package.json') && !has('index.html')) return { why: 'There is no vite.config at the top of this project, and no index.html. whopainted works with Vite and with plain HTML for now.' };
  if (!has('index.html')) return { why: 'There is no web page here: no vite.config and no index.html at the top of the repository.' };
  return { kind: 'plain' };
}

export const builtWithVite = (files) => files.some(({ path }) => VITE.test(path));
