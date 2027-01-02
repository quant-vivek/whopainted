# Work on whopainted

```bash
npm install
npm test                        # the parts, one second
node test/whole.browser.js      # from the command to a working rewind, on a small project it writes itself
                                # add pnpm, yarn or yarn-modern to try another package manager
node test/frames.browser.js     # a page with frames that lead back to itself
```

Before a bigger change, open an issue, so that we can agree on it first.

## Where things are

| File | Does |
| --- | --- |
| `bin/whopainted.js` | the command |
| `src/support.js` | says whether a project can be shown, and why not |
| `src/build.js` | builds old versions |
| `src/yarn.js` | what is different with yarn |
| `src/capture.js` | opens every version, follows its parts and takes their pictures |
| `src/track.js` | decides which element is which in two versions |
| `src/look.js` | decides whether two pictures look the same |
| `src/request.js` | writes the request for a coding agent |
| `viewer/rewind.js` | what runs in the page while you scroll |
| `tools/`, `site/` | the public page and its video, not part of the package |

## Checks on real projects

```bash
git clone https://github.com/gabrielecirulli/2048.git app/2048
git clone https://github.com/satnaing/shadcn-admin.git app/shadcn-admin
node src/capture.js app/2048 out/2048
node src/capture.js app/shadcn-admin out/shadcn-admin   # about 25 minutes the first time
npm run test:pointer
```

A wrong match or a step that nobody can see is a bug. When you fix one, add the case to `test/track.test.js` or
`test/look.test.js`.

## The public page

```bash
node tools/export.js out/shadcn-admin out/public/app https://quant-vivek.github.io/whopainted/app/ https://github.com/satnaing/shadcn-admin
node tools/own-past.js          # 15 seconds: pictures of the page's own earlier versions, and site/index.html itself
node tools/preview.js           # shows it at the address it prints
node test/page.browser.js       # 20 seconds: wheel, fingers and keys in windows of eight sizes
```

The page goes back through its own commits on `main`. To give another part of it a past, put `data-past="name"` on the
part, and `data-part` with an empty `<div class="time"></div>` around it. Do not give the part an id or a class it did
not have before, or its older versions are taken for something else.

The video needs ffmpeg and a running `node src/serve.js out/shadcn-admin`:

```bash
node tools/film.js http://127.0.0.1:4848 out/whopainted-narrated.mp4 story
```

The words are in `tools/story.js`. A natural voice is optional, see `tools/natural.js`.
