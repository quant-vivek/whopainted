# whopainted

Point at any part of your web app and scroll. Only that part goes back through its git history, right where it is, while
the live page around it stays as it is today.

**[Try it in your browser](https://quant-vivek.github.io/whopainted/)** on a real React app with three years of history.

[![The sidebar of a dashboard shown as it was in April 2024, inside the page of today](https://quant-vivek.github.io/whopainted/poster.jpg)](https://quant-vivek.github.io/whopainted/)

Found a look you liked better? **Bring this back** copies a request for Claude Code, Cursor or any other coding agent,
with the commit, pictures of then and now, and the files where that part was written.

## Use it on your project

Run this in the folder of your project. Nothing is added to your app, and your code is only read.

```bash
npx playwright@1.57 install chromium
npx github:quant-vivek/whopainted --few 8
```

That opens 8 versions spread over the history, to see if it works for you. Leave out `--few 8` for all of them. The first
time takes a while, because each version is built with the packages it had at the time: about 4 minutes for 100 commits of
one project, 25 minutes for 386 commits of another. Builds are kept in `~/.cache/whopainted`, so the next run takes a minute
or two. Delete that folder to get the space back.

It needs Node 20 or newer and git. It works with Vite and an npm or pnpm lockfile, and with plain HTML.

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
- Packages come from the npm registry. Captured pages may load Google Fonts and nothing else from outside.

## Limits

- Building works for Vite with an npm or pnpm lockfile. Not for yarn, Next.js or webpack yet.
- It sees commits only, not changes you have not committed.
- Only the page at `/` is captured. Shared parts such as a sidebar keep their history on other pages.
- Nothing that needs a login, a database or its own server.
- Commits that do not build, or lost their own stylesheet, are skipped. The note says so when a change may be theirs.
- Captured in light mode at 1280 pixels wide. Animations and hover states are not recorded.
- After new commits, run the capture again. Only new versions are built, but all are opened.

## Work on it

```bash
git clone https://github.com/quant-vivek/whopainted.git && cd whopainted && npm install
npm test
```

The checks with a real pointer need two captured projects:

```bash
git clone https://github.com/gabrielecirulli/2048.git app/2048
git clone https://github.com/satnaing/shadcn-admin.git app/shadcn-admin
node src/capture.js app/2048 out/2048 && node test/rewind.browser.js
node src/capture.js app/shadcn-admin out/shadcn-admin && node test/react.browser.js
```

`src/export.js` makes the app of the public page, `site/index.html` is the page around it, and `src/film.js` records the video
with the script in `src/story.js`.

## Thanks

Tested on [shadcn-admin](https://github.com/satnaing/shadcn-admin) by Sat Naing,
[TailAdmin](https://github.com/TailAdmin/free-react-tailwind-admin-dashboard) and
[2048](https://github.com/gabrielecirulli/2048) by Gabriele Cirulli, all MIT. Their authors are not involved in this project.

## License

MIT
