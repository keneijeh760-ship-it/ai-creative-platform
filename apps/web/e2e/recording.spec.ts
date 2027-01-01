import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createProject, exportVideo, ffmpeg, media, openEditor, probe, timeline, workFolder } from './support';

/** The picture and sound of these devices are made up by the browser. A real camera or screen is never opened. */
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] } });

/** Remembers every track that is given out, and replaces the screen by a still picture with a flash and a beep in it. */
async function watchDevices(page: Page, camera: 'fake' | 'flash' = 'fake'): Promise<void> {
  await page.addInitScript((kind) => {
    const scope = window as unknown as { tracks: MediaStreamTrack[]; flash: () => MediaStream };
    scope.tracks = [];
    const drawn = (width: number, height: number, flashing: boolean) => {
      const canvas = document.createElement('canvas');
      Object.assign(canvas, { width, height });
      const context = canvas.getContext('2d')!;
      const sound = new AudioContext();
      const out = sound.createMediaStreamDestination();
      const gain = sound.createGain();
      gain.gain.value = 0;
      const tone = sound.createOscillator();
      tone.frequency.value = 800;
      tone.connect(gain).connect(out);
      tone.start();
      context.fillStyle = flashing ? '#000' : '#f08020';
      context.fillRect(0, 0, width, height);
      const began = performance.now();
      if (flashing)
        setInterval(() => {
          const on = (performance.now() - began) % 1000 < 200;
          context.fillStyle = on ? '#fff' : '#000';
          context.fillRect(0, 0, width, height);
          gain.gain.value = on ? 0.5 : 0;
        }, 15);
      return new MediaStream([...canvas.captureStream(30).getTracks(), ...out.stream.getTracks()]);
    };
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (want) => {
      const stream = kind === 'flash' && want?.video ? drawn(1280, 720, true) : await real(want);
      scope.tracks.push(...stream.getTracks());
      return stream;
    };
    navigator.mediaDevices.getDisplayMedia = async (want) => {
      const stream = drawn(1280, 720, false);
      if (!want?.audio) stream.getAudioTracks().forEach((track) => stream.removeTrack(track));
      scope.tracks.push(...stream.getTracks());
      return stream;
    };
  }, camera);
}
const live = (page: Page) => page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter((track) => track.readyState === 'live').length);
const recorder = (page: Page) => page.getByRole('dialog', { name: 'Record video' });

async function start(page: Page, name: string, camera?: 'flash'): Promise<string> {
  await watchDevices(page, camera);
  await openEditor(page);
  await createProject(page, name);
  await media(page).getByRole('button', { name: 'Record', exact: true }).click();
  return workFolder();
}
const press = (page: Page, name: string) => recorder(page).getByRole('button', { name, exact: true }).click();
const saveClip = (page: Page) => press(page, 'Keep and add to the timeline');
const added = (page: Page) => expect(page.getByText('Recording added to the timeline.')).toBeVisible({ timeout: 90_000 });

test('films with the camera, waits in a pause, takes again and leaves the camera off', async ({ page }) => {
  const dir = await start(page, 'Film', 'flash');
  const dialog = recorder(page);
  await expect(dialog.getByLabel('Camera view')).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
  expect(await live(page)).toBe(2);
  await dialog.getByLabel('Shape').selectOption('9:16');
  await dialog.getByLabel('Countdown').selectOption('3');
  await dialog.getByLabel('Words to read while you record').fill('These words must never be in the file. '.repeat(20));
  await press(page, 'Record');
  await expect(dialog.getByRole('timer')).toHaveText('3');
  await expect(dialog.getByText('Recording', { exact: true })).toBeVisible();
  const moved = () => dialog.getByTestId('prompter-words').evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).f);
  await expect.poll(moved).toBeLessThan(-5);
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'record-camera.png') });
  await press(page, 'Start over');
  await press(page, 'Record');
  await expect(dialog.getByText('Recording', { exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  await press(page, 'Pause');
  // A slow computer may still draw the frame it had begun when the button was pressed.
  await page.waitForTimeout(300);
  const still = await moved();
  await page.waitForTimeout(2000);
  expect(await moved()).toBe(still);
  await press(page, 'Go on');
  await page.waitForTimeout(1500);
  await press(page, 'Stop');
  await expect(dialog.getByLabel('Your recording')).toBeVisible();
  expect(await live(page)).toBe(0);
  await saveClip(page);
  await added(page);
  await expect(dialog).toHaveCount(0);
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByText('Film', { exact: true }).first().click();
  await media(page).getByRole('button', { name: /^Camera 1\.mp4,/ }).waitFor();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const file = join(dir, 'out.mp4');
  await exportVideo(page, file);
  // Two times one and a half seconds, without the two seconds of the pause.
  expect((await probe(file)).duration).toBeGreaterThan(2.7);
  expect((await probe(file)).duration).toBeLessThan(4.2);
  if (process.env.PT_OUT) await ffmpeg('-i', file, '-vf', 'select=eq(n\\,40)', '-frames:v', '1', join(process.env.PT_OUT, 'record-export.png'));
});

/** Everything the browser wrote for the take that is being reviewed. */
const rawRecording = (page: Page) =>
  page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('takes');
    const pieces: [string, File][] = [];
    for await (const [name, handle] of folder.entries()) if (/\.camera\.\d+$/.test(name)) pieces.push([name, await (handle as FileSystemFileHandle).getFile()]);
    const bytes = new Uint8Array(await new Blob(pieces.sort(([a], [b]) => a.localeCompare(b)).map(([, file]) => file)).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  });
async function flashesAndBeeps(file: string): Promise<{ flashes: number[]; beeps: number[] }> {
  const find = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => Number(match[1]));
  return {
    flashes: find(await ffmpeg('-i', file, '-vf', 'blackdetect=d=0.3:pix_th=0.3', '-an', '-f', 'null', '-'), /black_end:([\d.]+)/g),
    beeps: find(await ffmpeg('-i', file, '-af', 'silencedetect=n=-30dB:d=0.3', '-vn', '-f', 'null', '-'), /silence_end: ([\d.]+)/g),
  };
}

test('picture and sound stay together from the camera to the export', async ({ page }) => {
  const dir = await start(page, 'Sync', 'flash');
  await recorder(page).getByLabel('Countdown').selectOption('0');
  await press(page, 'Record');
  await page.waitForTimeout(4500);
  await press(page, 'Stop');
  await expect(recorder(page).getByLabel('Your recording')).toBeVisible();
  const raw = join(dir, 'raw.webm');
  await writeFile(raw, Buffer.from(await rawRecording(page), 'base64'));
  await saveClip(page);
  await added(page);
  const file = join(dir, 'out.mp4');
  await exportVideo(page, file);
  const before = await flashesAndBeeps(raw);
  const after = await flashesAndBeeps(file);
  console.warn('recorded', JSON.stringify(before), 'exported', JSON.stringify(after));
  expect(after.flashes.length).toBeGreaterThan(2);
  // What we do to a recording moves nothing: each flash is as far from its beep as it was when the browser wrote it.
  const gaps = ({ flashes, beeps }: typeof after) => flashes.map((flash) => beeps.map((beep) => beep - flash).sort((x, y) => Math.abs(x) - Math.abs(y))[0]!);
  gaps(after).forEach((gap, i) => expect(Math.abs(gap - gaps(before)[i]!)).toBeLessThan(0.045));
  for (const gap of gaps(after).slice(0, 3)) expect(Math.abs(gap)).toBeLessThan(0.08);
});

test('says so and keeps the recording when the camera is unplugged, and never starts without a picture', async ({ page }) => {
  await start(page, 'Unplugged', 'flash');
  const dialog = recorder(page);
  const unplug = () =>
    page.evaluate(() => {
      const track = (window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter((item) => item.kind === 'video' && item.readyState === 'live').at(-1)!;
      track.stop();
      track.dispatchEvent(new Event('ended'));
    });
  await dialog.getByLabel('Countdown').selectOption('0');
  await expect(dialog.getByRole('button', { name: 'Record', exact: true })).toBeEnabled();
  await unplug();
  await expect(dialog.getByRole('alert')).toContainText('disconnected');
  await expect(dialog.getByRole('button', { name: 'Record', exact: true })).toBeDisabled();
  await press(page, 'Try again');
  await press(page, 'Record');
  await page.waitForTimeout(2500);
  await unplug();
  await expect(dialog.getByRole('alert')).toContainText('disconnected. What was recorded before that is kept.');
  expect(await live(page)).toBe(0);
  await saveClip(page);
  await added(page);

  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const Silent = (window as unknown as { MediaStreamTrackGenerator: new (options: { kind: 'video' }) => MediaStreamTrack }).MediaStreamTrackGenerator;
      const video = new Silent({ kind: 'video' });
      return new MediaStream([video, ...context.createMediaStreamDestination().stream.getTracks()]);
    };
  });
  await media(page).getByRole('button', { name: 'Record', exact: true }).click();
  await expect(dialog.getByText('Waiting for the picture of the camera')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Record', exact: true })).toBeDisabled();
  await expect(dialog.getByRole('alert')).toContainText('The camera gives no picture.', { timeout: 25_000 });
});

test('a recording survives a closed page and a full disk', async ({ page }) => {
  // Drawn, not the made-up camera of the browser: this is about the files, and that camera stops when memory is short.
  await start(page, 'Cut off', 'flash');
  await recorder(page).getByLabel('Countdown').selectOption('0');
  await press(page, 'Record');
  await page.waitForTimeout(3500);
  page.on('dialog', (dialog) => void dialog.accept());
  await page.reload();
  await page.getByText('Cut off', { exact: true }).first().click();
  const offer = page.getByRole('dialog', { name: 'A recording was not finished' });
  await expect(offer).toBeVisible();
  await offer.getByRole('button', { name: 'Keep it' }).click();
  await added(page);
  await expect(offer).toHaveCount(0);
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();

  await page.evaluate(() => {
    const write = FileSystemFileHandle.prototype.createWritable;
    let left = 4;
    FileSystemFileHandle.prototype.createWritable = function (...args) {
      return left-- > 0 ? write.apply(this, args) : Promise.reject(new DOMException('full', 'QuotaExceededError'));
    };
    (window as unknown as { space: () => void }).space = () => (FileSystemFileHandle.prototype.createWritable = write);
  });
  await media(page).getByRole('button', { name: 'Record', exact: true }).click();
  await recorder(page).getByLabel('Countdown').selectOption('0');
  await press(page, 'Record');
  await expect(recorder(page).getByRole('alert')).toContainText('What was recorded before that is kept.', { timeout: 15_000 });
  await page.evaluate(() => (window as unknown as { space: () => void }).space());
  await saveClip(page);
  await added(page);
  await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();
});

test('records a still screen with the camera as a clip of its own on top', async ({ page }) => {
  const dir = await start(page, 'Tutorial', 'flash');
  const dialog = recorder(page);
  await press(page, 'Screen or window');
  await dialog.getByLabel('Put my camera in a corner').check();
  await dialog.getByLabel('Countdown').selectOption('0');
  await expect(dialog.getByTestId('system-sound')).toContainText('not recorded');
  await expect(dialog.getByLabel('Words to read while you record')).toHaveCount(0);
  await press(page, 'Choose what to record');
  await expect(dialog.getByLabel('Screen view')).toBeVisible();
  await press(page, 'Record');
  await page.waitForTimeout(3000);
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'record-screen.png') });
  await press(page, 'Stop');
  await saveClip(page);
  await added(page);
  expect(await live(page)).toBe(0);
  await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(timeline(page).getByText('2 clips', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeEnabled();
  await page.keyboard.press('Control+Shift+z');
  await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();
  const file = join(dir, 'out.mp4');
  await exportVideo(page, file);
  expect((await probe(file)).duration).toBeGreaterThan(2.5);
  if (process.env.PT_OUT) await ffmpeg('-i', file, '-vf', 'select=eq(n\\,60)', '-frames:v', '1', join(process.env.PT_OUT, 'screen-export.png'));
});
