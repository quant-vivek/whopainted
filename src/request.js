/*
 * Writes what a coding agent needs to bring an old look back: which part, which commit, two pictures and
 * the files where that part was written at the time.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const CODE = ['tsx', 'jsx', 'ts', 'js', 'vue', 'svelte', 'html', 'css', 'scss', 'sass', 'less'].map((end) => `*.${end}`);
const NOT_SOURCE = /(^|\/)(node_modules|dist|build|coverage|public)\/|\.(test|spec|stories)\.|\.min\./;

/** The files of one commit that mention the most of what was on the page. A rare word says more than a common one. */
export async function sourcesOf(repo, sha, parts) {
  const unique = (values, least) => [...new Set(values.map((value) => value.trim()).filter((value) => value.length >= least))];
  const classes = unique(parts.map(([, classNames]) => classNames), 12).sort((a, b) => b.length - a.length).slice(0, 14);
  const texts = unique(parts.map(([, , text]) => text), 3).slice(0, 14);
  const score = new Map();
  await Promise.all([...classes, ...texts].map(async (words) => {
    const { stdout } = await run('git', ['-C', repo, 'grep', '-l', '-z', '-F', '-e', words, sha, '--', ...CODE], { maxBuffer: 1e8 }).catch(() => ({ stdout: '' }));
    const files = stdout.split('\0').filter(Boolean).map((line) => line.slice(sha.length + 1)).filter((file) => !NOT_SOURCE.test(file));
    for (const file of files) score.set(file, (score.get(file) ?? 0) + 1 / files.length);
  }));
  // One file too many costs the agent a minute. One too few can cost the result.
  return [...score].filter(([, points]) => points >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([file]) => file);
}

const LABELS = { 'background-color': 'background', color: 'text colour', 'font-family': 'font', 'font-size': 'text size', 'font-weight': 'text weight', 'border-radius': 'corners', 'box-shadow': 'shadow', padding: 'padding', 'border-top': 'top border', 'border-right': 'right border', 'border-bottom': 'bottom border', 'border-left': 'left border' };
const day = (date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(date.slice(0, 10)));
const commit = ({ sha, date, message }) => `${sha.slice(0, 10)} (${day(date)}, "${message}")`;
const unseen = (value = '') => /^0px |\bnone\b/.test(value); // a border without width
const size = ([, , width, height]) => `${Math.round(width)} × ${Math.round(height)} px`;

/** `then` and `today` are looks with their version, parts, styles and picture. `until` is the version that changed it. */
export function requestFor({ then, today, until, sources, page, repository }) {
  const words = today.parts.map(([, , text]) => text).filter(Boolean).join(' · ').slice(0, 160);
  const [tag, classes] = today.parts[0];
  const differences = Object.entries(LABELS).filter(([name]) => then.style[name] !== today.style[name] && !(unseen(then.style[name]) && unseen(today.style[name]))).map(([name, label]) => `- ${label}: ${then.style[name]} then, ${today.style[name]} today`);
  if (then.behind !== today.behind) differences.unshift(`- the page behind it: ${then.behind} then, ${today.behind} today`);
  if (size(then.box) !== size(today.box)) differences.push(`- size: ${size(then.box)} then, ${size(today.box)} today`);
  return `Bring back an earlier look of one part of this app. Change only that part.
${repository ? `\nThe app: ${repository}\n` : ''}
The part, as it is today on the page \`${page}\`:
- element: \`<${tag}${classes ? ` class="${classes}"` : ''}>\`
${words ? `- words in it: ${words}\n` : ''}
The look to bring back is from commit ${commit(then.version)}.
It was changed by commit ${commit(until)}${until.unsure ? `, or by one of the ${until.unsure} commit(s) right before that one` : ''}.

Open both pictures first:
- then: ${then.picture}
- today: ${today.picture}
${sources.length ? `\nWhere it was probably written at the time. Read these with git, for example \`git show ${then.version.sha.slice(0, 10)}:${sources[0]}\`:\n${sources.map((file) => `- ${file}`).join('\n')}\n` : ''}${differences.length ? `\nMeasured on the outermost element:\n${differences.join('\n')}\n` : ''}
How to do it:
1. Do not revert or check out the old commit. Write the old look into today's code.
2. Bring back how it looks: colours, spacing, sizes, shapes and arrangement. Keep today's words, links, data and behaviour.
3. Use the packages and components the app has today, even if the old code used others.
4. If the component is shared, make sure the other places that use it look the same as before.
5. Run the project's own checks, then open the page and compare it with the "then" picture.
6. Say what you changed, and what you could not bring back.
`;
}

/** The request for one old look of one element. `pictureAt` gives the place of a picture. */
export async function requestAbout(one, at, { history, details, repo, pictureAt, repository }) {
  const { looks, today } = details[one.id];
  const then = { ...looks[at], version: history.versions[one.looks[at].step], picture: pictureAt(one.looks[at].picture) };
  return requestFor({
    then, today: { ...today, picture: pictureAt(one.looks.at(-1).picture) }, until: history.versions[one.looks[at + 1].step], sources: await sourcesOf(repo, then.version.sha, then.parts), page: '/', repository,
  });
}
