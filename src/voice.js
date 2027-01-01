/*
 * Puts a voice and captions on a film. The voice is the one built into macOS, a natural one (see
 * natural.js), or your own: put recordings named 1.wav, 2.wav and so on in a folder and give that folder.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { isNatural, sayNaturally } from './natural.js';

const run = promisify(execFile);
const STRIP = 96; // height of the captions, under the page and never over it

/** Gives every line its sound file and how long it takes. */
export async function speak(lines, folder, { voice = 'Samantha', own } = {}) {
  await mkdir(folder, { recursive: true });
  const natural = isNatural(voice);
  if (natural) {
    const raw = lines.map((_, at) => join(folder, `${at + 1}-raw.wav`));
    await sayNaturally(lines.map(({ text, spoken = text }) => spoken), raw, voice);
    // It leaves a silence around each line, which would pull the words away from the picture.
    const trim = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse';
    await Promise.all(raw.map((file, at) => run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-af', `${trim},${trim}`, join(folder, `${at + 1}.wav`)])));
  }
  return Promise.all(lines.map(async ({ text, spoken = text }, at) => {
    const recorded = own && join(own, `${at + 1}.wav`);
    const sound = recorded && existsSync(recorded) ? recorded : join(folder, `${at + 1}.${natural ? 'wav' : 'aiff'}`);
    if (sound !== recorded && !natural) await run('say', ['-v', voice, '-r', '172', '-o', sound, spoken]);
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', sound]);
    return { text, sound, seconds: Number(stdout) };
  }));
}

/** `cues` say when each line starts and ends, in seconds from the start of the film. */
export async function narrate({ film, file, folder, cues, browser, size }) {
  const page = await browser.newPage({ viewport: { width: size.width, height: STRIP }, deviceScaleFactor: 2 });
  for (const [at, { text }] of cues.entries()) {
    await page.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center;background:#17203d;color:#fff;font:500 27px/1.2 'Avenir Next',system-ui,sans-serif"></body>`);
    await page.evaluate((words) => { document.body.textContent = words; }, text);
    await writeFile(join(folder, `${at + 1}.png`), await page.screenshot());
  }
  await page.close();
  const width = 1680; const strip = Math.round((STRIP * width) / size.width / 2) * 2;
  const pictures = cues.map((_, at) => `[${at + 1}:v]scale=${width}:${strip}[c${at}]`);
  let last = 'page';
  const layers = cues.map(({ from, to }, at) => { const next = `v${at}`; const layer = `[${last}][c${at}]overlay=0:H-h:enable='between(t,${from.toFixed(3)},${to.toFixed(3)})'[${next}]`; last = next; return layer; });
  const sounds = cues.map(({ from }, at) => `[${cues.length + 1 + at}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(from * 1000)}:all=1[a${at}]`);
  const graph = [`[0:v]pad=iw:ih+${strip}:0:0:color=0x17203d[page]`, ...pictures, ...layers, ...sounds,
    `${cues.map((_, at) => `[a${at}]`).join('')}amix=inputs=${cues.length}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,apad[sound]`].join(';');
  await run('ffmpeg', ['-v', 'error', '-y', '-i', film, ...cues.flatMap((_, at) => ['-i', join(folder, `${at + 1}.png`)]), ...cues.flatMap(({ sound }) => ['-i', sound]),
    '-filter_complex', graph, '-map', `[${last}]`, '-map', '[sound]', '-shortest', '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', file], { maxBuffer: 1e8 });
  const stamp = (seconds) => new Date(seconds * 1000).toISOString().slice(11, 23).replace('.', ',');
  await writeFile(file.replace(/\.mp4$/, '.srt'), cues.map(({ from, to, text }, at) => `${at + 1}\n${stamp(from)} --> ${stamp(to)}\n${text}\n`).join('\n'));
}
