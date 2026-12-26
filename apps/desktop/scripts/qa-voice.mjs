/* global window, navigator, performance, setTimeout, webkitSpeechRecognition, MediaRecorder */
/**
 * Reports what voice input can really do in the installed Electron: whether Web Speech returns results, and whether
 * microphone capture works. Uses Chromium's fake microphone, so nothing is recorded from the user.
 * Usage: node scripts/qa-voice.mjs [--app <dir>]
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { _electron as electron } from '@playwright/test';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({ options: { app: { type: 'string', default: desktop } } });
const userData = await mkdtemp(join(tmpdir(), 'acp-qa-voice-'));
const env = { ...process.env, ACP_USER_DATA_DIR: userData, ACP_RENDERER_URL: '' };
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', resolve(values.app)],
  env,
});
try {
  const page = await app.firstWindow();
  await page.getByRole('heading', { name: 'Local projects', exact: true }).waitFor();
  const versions = await app.evaluate(() => ({
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  }));
  const speech = await page.evaluate(
    () =>
      new Promise((done) => {
        if (!('webkitSpeechRecognition' in window)) return done({ available: false, events: [] });
        const at = performance.now();
        const events = [];
        const recognition = new webkitSpeechRecognition();
        recognition.interimResults = true;
        for (const name of ['start', 'audiostart', 'speechstart', 'result', 'nomatch', 'error', 'end']) {
          recognition.addEventListener(name, (event) => {
            events.push({
              name,
              ms: Math.round(performance.now() - at),
              ...(event.error ? { error: event.error } : {}),
            });
            if (name === 'end') done({ available: true, events });
          });
        }
        recognition.start();
        setTimeout(() => done({ available: true, events, timedOut: true }), 12_000);
      }),
  );
  const capture = await page.evaluate(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      let bytes = 0;
      recorder.ondataavailable = (event) => (bytes += event.data.size);
      recorder.start(200);
      await new Promise((done) => setTimeout(done, 1200));
      recorder.stop();
      stream.getTracks().forEach((track) => track.stop());
      return { ok: true, mimeType: recorder.mimeType, bytes };
    } catch (error) {
      return { ok: false, error: `${error.name}: ${error.message}` };
    }
  });
  console.log(JSON.stringify({ versions, speech, capture }, null, 2));
} finally {
  await app.close();
  await rm(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
}
