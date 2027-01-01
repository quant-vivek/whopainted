/*
 * A natural voice that runs on this computer: Kokoro, an open model (Apache 2.0). It is optional, so it lives
 * in `.cache/voice` and not in the project:
 *   npm install --prefix .cache/voice --ignore-scripts kokoro-js@1.2.1
 * The first time it fetches the model, 92 MB, from huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const home = resolve('.cache/voice/node_modules/kokoro-js/dist/kokoro.js');
export const isNatural = (voice = '') => /^[ab][fm]_/.test(voice);

/** Writes each text to its own sound file. */
export async function sayNaturally(texts, files, voice) {
  if (!existsSync(home)) throw new Error('The natural voice is not installed. See tools/natural.js for how.');
  const { KokoroTTS } = await import(pathToFileURL(home));
  const speaker = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
  for (const [at, text] of texts.entries()) await (await speaker.generate(text, { voice })).save(files[at]);
}
