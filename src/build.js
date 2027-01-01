/*
 * Turns old versions of an app that needs building into plain folders that can be served.
 *
 * Every version gets the packages it had at the time, from its own lockfile. That is old code from many
 * strangers, so package install scripts never run, and a build gets no network, none of your
 * environment variables and, on macOS, no sight of the home folder.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, realpath, rename, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { clear, fileAt, filesAt, unpack } from './git.js';
import { limit, pool } from './pool.js';
import { builtWithVite } from './support.js';
import { isYarnPatch, neededSettings, yarnCommand, yarnSettings } from './yarn.js';

const run = promisify(execFile);
const NOT_THE_PAGE = /(^|\/)(\.github|\.vscode|\.husky)\/|^\.yarn\/(cache|releases|plugins|sdks)\/|^\.pnp\.|\.(md|test\.[jt]sx?)$|(^|\/)(eslint|\.eslint|\.prettier|prettier|knip|cz)[^/]*$/;
const LOCKS = { pnpm: ['pnpm-lock.yaml', 'pnpm-workspace.yaml'], npm: ['package-lock.json'], yarn: ['yarn.lock', '.yarnrc.yml'] };
const INSTALLS = 4;
const BUILDS = 5;
const short = (text) => createHash('sha1').update(text).digest('hex').slice(0, 16);

/** pnpm only reads the lockfile format of its own time. */
export function pnpmFor(lockfile) {
  if (lockfile.startsWith('---')) return '12';
  return /^lockfileVersion: '?[56]/.test(lockfile) ? '8' : '10';
}

/** Which package manager a version was written for, going by its lockfile. */
export const managerOf = (files) => Object.keys(LOCKS).find((name) => files.some(({ path }) => path === LOCKS[name][0]));

/** The same for two versions whose page cannot differ, so that it is built only once. */
export const pageKey = (files) => short(files.filter(({ path }) => !NOT_THE_PAGE.test(path)).map(({ path, blob }) => `${blob} ${path}`).join('\n'));

const nodeFolder = dirname(process.execPath);
// npm comes with node. Started this way it needs no shell, so it is the same on every system.
const npmFolder = [join(nodeFolder, 'node_modules', 'npm', 'bin'), join(dirname(nodeFolder), 'lib', 'node_modules', 'npm', 'bin')].find((folder) => existsSync(folder));
const npm = (tool, rest, options) => (npmFolder ? run(process.execPath, [join(npmFolder, `${tool}-cli.js`), ...rest], options) : run(tool, rest, options));
const plainEnvironment = (cache) => ({
  PATH: process.platform === 'win32' ? [nodeFolder, process.env.PATH].join(delimiter) : [nodeFolder, '/usr/bin', '/bin'].join(delimiter), ...(process.platform === 'win32' && { SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec, USERPROFILE: join(cache, 'home'), TEMP: join(cache, 'tmp'), TMP: join(cache, 'tmp') }), HOME: join(cache, 'home'), TMPDIR: join(cache, 'tmp'), CI: '1',
  npm_config_userconfig: join(cache, 'home', 'no-settings'), npm_config_cache: join(cache, 'npm'), npm_config_manage_package_manager_versions: 'false', npm_config_pm_on_fail: 'ignore',
});

function fenced(cache, work, command) {
  if (process.platform !== 'darwin') return command;
  const rules = `(version 1)(allow default)(deny network*)
    (deny file-write*)(allow file-write* (subpath "${cache}") (subpath "${work}") (subpath "/dev"))
    (deny file-read-data (subpath "${homedir()}"))(allow file-read-data (subpath "${cache}") (subpath "${dirname(nodeFolder)}"))`;
  return ['/usr/bin/sandbox-exec', '-p', rules, ...command];
}

/** The lines of a failed command that say what went wrong, without its warnings and stack. */
export function reasonOf({ stderr = '', stdout = '', message = '', killed = false }) {
  if (killed) return 'it took too long and was stopped (timed out)'; // not remembered, so that the next run tries again
  const lines = `${stderr}\n${stdout}`.replace(/\u001b\[[\d;]*m/g, '').split('\n').map((line) => line.trim())
    .filter((line) => line && !/^(npm warn|npm error (code|A complete log|\/)|at |\^|node:|triggerUncaught|Progress|Browserslist|\[Browserslist|npx |Why you|vite v|transforming|✓|[x✗] Build failed|error during build|Build failed with|\[PLUGIN_TIMINGS|The slowest|\d+ hooks are|│|╭|╰|─|errors: \[|rendering|\})/i.test(line));
  const from = lines.findIndex((line) => /error|failed|ERR_/i.test(line));
  return (lines.slice(Math.max(0, from), Math.max(0, from) + 3).join(' | ') || message).slice(0, 300);
}

/** Installs one set of packages exactly as its lockfile says. Scripts that come with packages never run. */
async function installPackages(repo, { sha, files, manager, folder }, cache, env) {
  await clear(folder);
  await mkdir(folder, { recursive: true });
  const beside = manager === 'yarn' ? ['yarn.lock'] : LOCKS[manager]; // the settings of yarn can hold code, so they are not copied as they are
  for (const name of ['package.json', ...beside]) if (files.some(({ path }) => path === name)) await writeFile(join(folder, name), await fileAt(repo, sha, name));
  // A big app has more than a thousand packages, and a slow connection does not make a version a broken one.
  const options = { env, cwd: folder, maxBuffer: 1e8, timeout: 900_000 };
  if (manager === 'pnpm') {
    const version = pnpmFor(await fileAt(repo, sha, LOCKS.pnpm[0]));
    await npm('npx', ['--yes', `pnpm@${version}`, 'install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile', '--store-dir', join(cache, 'store')], options);
    return;
  }
  if (manager === 'yarn') {
    for (const { path } of files.filter((file) => isYarnPatch(file.path))) { await mkdir(dirname(join(folder, path)), { recursive: true }); await writeFile(join(folder, path), await fileAt(repo, sha, path)); }
    const settings = files.some(({ path }) => path === '.yarnrc.yml') ? neededSettings(await fileAt(repo, sha, '.yarnrc.yml')) : '';
    await writeFile(join(folder, yarnSettings), settings);
    const lockfile = await fileAt(repo, sha, 'yarn.lock');
    const install = (exactly) => { const command = yarnCommand(lockfile, cache, exactly); return npm('npx', ['--yes', ...command.rest], { ...options, env: { ...env, ...command.env } }); };
    // Not exactly is for a lockfile that was not updated together with package.json, or that is of an older yarn.
    await install(true).catch((error) => (/frozen-lockfile|YN0028|lockfile (needs|would)/i.test(`${error.stderr}${error.stdout}`) ? install(false) : Promise.reject(error)));
    return;
  }
  const quiet = ['--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'];
  await npm('npm', ['ci', ...quiet], options)
    // Older projects were often installed with looser rules than npm has now.
    .catch((error) => (/ERESOLVE/.test(error.stderr) ? npm('npm', ['ci', '--legacy-peer-deps', ...quiet], options) : Promise.reject(error)))
    // The lockfile was not updated together with package.json. This keeps what it does say.
    .catch((error) => (/EUSAGE/.test(error.stderr) ? npm('npm', ['install', '--legacy-peer-deps', ...quiet], options) : Promise.reject(error)));
}

async function buildPage(repo, build, work, cache, env, base = '/') {
  const folder = join(work, build.sha);
  await unpack(repo, build.sha, folder);
  // Packages that are committed in yarn's own way would be found before the ones just installed.
  for (const name of ['.pnp.cjs', '.pnp.js', '.pnp.loader.mjs', '.pnp.data.json']) await clear(join(folder, name));
  await symlink(join(build.install.folder, 'node_modules'), join(folder, 'node_modules'), 'junction');
  const [command, ...rest] = fenced(cache, work, [process.execPath, 'node_modules/vite/bin/vite.js', 'build', '--outDir', 'whopainted-site', '--emptyOutDir', '--base', base]);
  try {
    await run(command, rest, { env, cwd: folder, maxBuffer: 1e8, timeout: 120_000 });
    await cp(join(folder, 'whopainted-site'), `${build.site}.part`, { recursive: true });
    await rename(`${build.site}.part`, build.site);
  } catch (error) {
    build.problem = `build: ${reasonOf(error)}`;
  }
  await clear(folder);
}

/** Gives each step a `site` folder, or a `problem` that says why it has none. */
export async function buildAll(repo, steps, cache, say = console.log) {
  // Outside every project: build tools look for settings in all folders above, and would find the wrong ones.
  const work = join(await realpath(tmpdir()), `whopainted-build-${process.pid}`);
  for (const folder of ['home', 'tmp', 'packages', 'sites', 'store']) await mkdir(join(cache, folder), { recursive: true });
  const env = plainEnvironment(cache);

  const installs = new Map();
  const builds = new Map();
  await pool(steps, 8, async (step) => {
    const files = await filesAt(repo, step.sha);
    const manager = managerOf(files);
    if (!manager) { step.problem = 'no npm, pnpm or yarn lockfile'; return; }
    if (!builtWithVite(files)) { step.problem = 'not built with Vite'; return; }
    const packages = short(files.filter(({ path }) => LOCKS[manager].includes(path)).map(({ blob }) => blob).join());
    if (!installs.has(packages)) installs.set(packages, { sha: step.sha, files, manager, folder: join(cache, 'packages', packages), builds: [] });
    step.page = pageKey(files);
    if (!builds.has(step.page)) builds.set(step.page, { sha: step.sha, install: installs.get(packages), site: join(cache, 'sites', step.page) });
  });

  // What failed once fails again, so that is remembered too. Trouble with the network is not.
  for (const build of builds.values()) {
    build.problem = await readFile(`${build.site}.problem`, 'utf8').catch(() => '');
    if (!build.problem && !existsSync(build.site)) build.install.builds.push(build);
  }
  const todo = [...installs.values()].filter((install) => install.builds.length > 0);
  const total = todo.reduce((sum, install) => sum + install.builds.length, 0);
  say(`${builds.size} different pages, ${total} to build, with ${todo.length} sets of packages`);

  // Fetch each package manager once before several installs want it at the same time.
  const tools = new Set();
  for (const { manager, sha } of todo) {
    if (manager === 'pnpm') tools.add(`pnpm@${pnpmFor(await fileAt(repo, sha, 'pnpm-lock.yaml'))}`);
    if (manager === 'yarn') tools.add(yarnCommand(await fileAt(repo, sha, 'yarn.lock'), cache).rest[0]);
  }
  for (const tool of tools) await npm('npx', ['--yes', tool, '--version'], { env: { ...env, YARN_IGNORE_PATH: '1' }, cwd: cache });
  let finished = 0;
  if (todo.length > 0) say('downloading the packages they used at the time, which takes longest');
  const atOnce = limit(BUILDS);
  await pool(todo, INSTALLS, async (install) => {
    const ready = existsSync(join(install.folder, 'done'));
    if (!ready) await installPackages(repo, install, cache, env).catch((error) => { install.problem = `install: ${reasonOf(error)}`; });
    await Promise.all(install.builds.map((build) => atOnce(async () => {
      if (install.problem) build.problem = install.problem; else await buildPage(repo, build, work, cache, env);
      if (build.problem && !/ENOTFOUND|ETIMEDOUT|ECONN|EAI_AGAIN|ENOSPC|timed out/i.test(build.problem)) await writeFile(`${build.site}.problem`, build.problem);
      finished += 1;
      if (finished === total || finished % Math.max(1, Math.round(total / 12)) === 0) say(`${finished} of ${total} built`);
    })));
    // A set of packages takes hundreds of megabytes, and is not needed again once its pages are built.
    await clear(install.folder);
  });
  await clear(work);
  for (const step of steps) {
    const build = builds.get(step.page);
    if (!build) continue;
    if (build.problem) step.problem = build.problem; else step.site = build.site;
  }
}

/** Builds one version for another address, such as a folder of a public site. */
export async function buildAt(repo, sha, cache, base, site) {
  const work = join(await realpath(tmpdir()), `whopainted-build-${process.pid}`);
  const env = plainEnvironment(cache);
  const files = await filesAt(repo, sha);
  const build = { sha, site, install: { sha, files, manager: managerOf(files), folder: join(cache, 'packages', 'one') } };
  await installPackages(repo, build.install, cache, env);
  await buildPage(repo, build, work, cache, env, base);
  await clear(build.install.folder);
  await clear(work);
  if (build.problem) throw new Error(build.problem);
}
