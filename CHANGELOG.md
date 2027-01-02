# Changes

## Not released yet

- A page that shows one of its own folders in a frame no longer opens itself inside itself until the capture hangs.

## 0.3.0

- Works with yarn, both classic (1) and modern (2 and newer). The yarn and the plugins that a project brings never run.
- An install may take 15 minutes instead of 4, and one that was stopped for taking too long is tried again next time.

## 0.2.0

- Uses the Chrome or Edge you have, so there is nothing else to install.
- Says before it starts when a project cannot be shown, and why: Next.js, yarn, bun, monorepos, no lockfile, no web page.
  Before, some of these ended in a crash or in a page that said “Not found”.
- Works on pages without a `<head>` tag.
- Notices when a whole area changes from one pale colour to another.
- Stopping the command also stops the page it serves. A port that is in use is explained.
- Says so when the newest commit could not be shown, or when the page is nearly empty.
- Warns before a history of more than 500 commits.

## 0.1.0

- First version.
