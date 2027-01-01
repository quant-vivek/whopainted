import { execFile, spawn } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** The steps of the main line, oldest first. */
export async function commits(repo) {
  const format = ['%H', '%aI', '%an', '%s'].join('%x1f');
  const { stdout } = await run('git', ['-C', repo, 'log', '--first-parent', '--reverse', `--format=${format}`]);
  return stdout.trim().split('\n').map((line) => {
    const [sha, date, author, message] = line.split('\x1f');
    return { sha, date, author, message };
  });
}

/** Removes a folder of ours. Windows can hold on to one for a moment, and a leftover is no reason to stop. */
export const clear = (folder) => rm(folder, { recursive: true, force: true, maxRetries: 8, retryDelay: 120 }).catch(() => {});

/** Unpack one version into its own folder. The repository itself is never touched. */
export async function unpack(repo, sha, folder) {
  await clear(folder);
  await mkdir(folder, { recursive: true });
  await new Promise((resolve, reject) => {
    const git = spawn('git', ['-C', repo, 'archive', sha]);
    const tar = spawn('tar', ['-x', '-C', folder]);
    git.stdout.pipe(tar.stdin);
    // tar stops at the end of the archive, before git has written its padding. Its exit code decides.
    tar.stdin.on('error', (error) => { if (error.code !== 'EPIPE') reject(error); });
    git.on('error', reject);
    tar.on('error', reject);
    tar.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Could not unpack ${sha}`))));
  });
}

/** Every file of one version, with the id of its contents. */
export async function filesAt(repo, sha) {
  const { stdout } = await run('git', ['-C', repo, 'ls-tree', '-r', '-z', sha], { maxBuffer: 1e8 });
  return stdout.split('\0').filter(Boolean).map((line) => {
    const [about, path] = line.split('\t');
    return { path, blob: about.split(' ')[2] };
  });
}

export async function fileAt(repo, sha, path) {
  return (await run('git', ['-C', repo, 'show', `${sha}:${path}`], { maxBuffer: 1e8 })).stdout;
}

/** Counts, for each step, the commits right before it that could not be shown. Its changes may be theirs. */
export function markUnsure(steps) {
  let missing = 0;
  for (const step of steps) {
    step.unsure = step.usable ? missing : 0;
    missing = step.usable ? 0 : missing + 1;
  }
}
