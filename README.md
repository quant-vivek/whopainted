# whopainted

Point at any part of your web app and scroll. Only that part goes back through its git history, right where it is, while
the live page around it stays as it is today.

**[Try it in your browser](https://quant-vivek.github.io/whopainted/)** on a real React app with three years of history.

[![Scrolling over the sidebar of a dashboard: only the sidebar goes back to its dark design of 2024](https://quant-vivek.github.io/whopainted/demo.gif)](https://quant-vivek.github.io/whopainted/)

Found a look you liked better? **Bring this back** copies a request for Claude Code, Cursor or any other coding agent,
with the commit, pictures of then and now, and the files where that part was written.

## Use it on your project

Run this in the folder of your project. Nothing is added to your app, and your code is only read.

```bash
npx github:quant-vivek/whopainted --few 8
```

That opens 8 versions spread over the history, to see if it works for you. Leave out `--few 8` for all of them. The first
time takes a while, because each version is built with the packages it had at the time: about 4 minutes for 100 commits of
one project, 25 minutes for 386 commits of another. Builds are kept in `~/.cache/whopainted`, so the next run takes a minute
or two. Delete that folder to get the space back.

It needs git, Node 20 or newer, and Chrome or Edge. Without those two browsers, run `npx playwright@1.57 install chromium` once.

| Your project | |
| --- | --- |
| Vite with npm, pnpm or yarn | works, tested with React; Vue and others should too, but nobody has tried |
| Plain HTML, CSS and JavaScript | works |
| bun, Next.js, an app inside a monorepo | not yet, and it tells you so before it starts |
| Pages behind a login, or that need a server to show anything | not yet |

Missing yours? [Say so](https://github.com/quant-vivek/whopainted/issues), that decides what comes next.

| Key | Does |
| --- | --- |
| `[` `]` | one look back, one forward |
| `+` `-` | take the bigger part around it, or the smaller one again |
| `c` | copy the request to bring this look back |
| `Esc` | stop rewinding |

## How it works

1. `src/build.js` builds each version, if the project needs building. Versions that cannot differ are built once.
2. `src/capture.js` opens every version in a browser and lists what is on the page. `src/steady.js` makes random numbers
   the same each time, so that sample data does not look like a redesign.
3. `src/track.js` follows each element from version to version, even when its class, text or wrapper changes.
4. `src/look.js` keeps only the changes a person can see.
5. `viewer/rewind.js` lays an element's past looks over its place on the live page, and finds the elements again when
   React replaces them.

## Bring this back

The button never changes your code. It copies text, and you decide what to do with it. The text asks the agent to write the
old look into today's code, keep today's words, links and data, and say what could not be brought back. `src/request.js`
writes it, and finds the source files by looking for the part's class names and words in the commit of that time. If commits
right before a change could not be built, the text says the change may be theirs.

Tried once from start to end: a fresh agent got only this text and restored the 2024 sidebar of shadcn-admin in today's
code, in two files, with the type-check and build passing.

## What it runs and what it fetches

- The repository is only read. Everything is served on this computer only.
- Building old versions runs old third-party build code. Package install scripts are switched off, and builds get none of
  your environment variables. On macOS they also have no network and cannot read your home folder. On other systems
  there is no such fence yet.
- With yarn, the copy of yarn and the plugins a project brings are not used, as they are code too. A current yarn reads
  the lockfile instead: 1 for classic lockfiles, 4 for those of yarn 2 and newer.
- Packages come from the npm registry. Captured pages may load Google Fonts and nothing else from outside.

## Limits

- Only the home page is opened. Shared parts such as a sidebar keep their history on other pages.
- It sees commits, not changes you have not committed.
- Commits that do not build are skipped. The note says so when a change may be theirs.
- It looks at light mode, at 1280 pixels wide. Animations and hover states are not recorded.
- A change that is hard to see can be missed, and two different elements can be taken for the same one. Tell me when you find one.
- After new commits only new versions are built, but all are opened again.

## Work on it

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes are in [CHANGELOG.md](CHANGELOG.md).

## Thanks

Tested on [shadcn-admin](https://github.com/satnaing/shadcn-admin) by Sat Naing,
[TailAdmin](https://github.com/TailAdmin/free-react-tailwind-admin-dashboard) and
[2048](https://github.com/gabrielecirulli/2048) by Gabriele Cirulli, all MIT. Their authors are not involved in this project.

## License

MIT
