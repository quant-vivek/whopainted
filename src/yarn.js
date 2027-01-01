/*
 * Installs packages from a yarn lockfile. There are two kinds that have little in common: classic (yarn 1) and
 * modern (yarn 2 and newer).
 *
 * A project can bring its own copy of yarn and plugins for it. Those are code, and would run during the
 * install, so they are left out. A current yarn of the same kind reads the lockfile instead.
 */
import { join } from 'node:path';

const CLASSIC = 'yarn@1.22.22';
const MODERN = '@yarnpkg/cli-dist@4';
// Modern yarn reads its settings from a file with this name, here and in all folders above. Ours is the only one it finds.
const SETTINGS = '.whopainted-yarn.yml';
/** The settings that say which packages to install. The others say where yarn, plugins and passwords are. */
const NEEDED = new Set(['packageExtensions', 'catalog', 'catalogs']);

export const isModern = (lockfile) => /^__metadata:/m.test(lockfile);

/** Keeps the parts of a settings file that decide which packages are installed. */
export function neededSettings(text) {
  let keep = false;
  return text.split('\n').filter((line) => {
    if (/^[^\s#]/.test(line)) keep = NEEDED.has(line.split(':')[0].trim().replace(/^["']|["']$/g, ''));
    return keep;
  }).join('\n');
}

/** What to run. `exactly` means that the lockfile may not be changed in any way. */
export function yarnCommand(lockfile, cache, exactly) {
  if (!isModern(lockfile)) {
    return {
      rest: [CLASSIC, 'install', '--ignore-scripts', '--ignore-engines', '--non-interactive', '--no-progress', '--no-default-rc', '--cache-folder', join(cache, 'yarn'), ...(exactly ? ['--frozen-lockfile'] : [])],
      env: { SKIP_YARN_COREPACK_CHECK: '1' },
    };
  }
  return {
    rest: [MODERN, 'install', '--mode=skip-build', ...(exactly ? ['--immutable'] : ['--no-immutable'])],
    env: {
      YARN_RC_FILENAME: SETTINGS, YARN_IGNORE_PATH: '1', YARN_NODE_LINKER: 'node-modules', YARN_ENABLE_SCRIPTS: 'false', YARN_ENABLE_TELEMETRY: 'false',
      YARN_ENABLE_GLOBAL_CACHE: 'true', YARN_GLOBAL_FOLDER: join(cache, 'yarn-modern'), YARN_ENABLE_PROGRESS_BARS: 'false', YARN_ENABLE_COLORS: 'false',
    },
  };
}

/** Files of a project that modern yarn needs next to the lockfile. */
export const isYarnPatch = (path) => /^\.yarn\/patches\/.+\.patch$/.test(path);
export { SETTINGS as yarnSettings };
