import { chromium } from 'playwright';

/** Starts a browser to open old versions in: Playwright's own if it is there, otherwise the Chrome or Edge on this computer. */
export async function launch() {
  const reasons = [];
  for (const options of [{}, { channel: 'chrome' }, { channel: 'msedge' }]) {
    try { return await chromium.launch(options); } catch (error) { reasons.push(error.message.split('\n')[0]); }
  }
  throw new Error(`It needs a browser to open old versions in, and found no Chrome, Edge or Chromium. Install one with:\n\n  npx playwright@1.57 install chromium\n\n${reasons.join('\n')}`);
}
