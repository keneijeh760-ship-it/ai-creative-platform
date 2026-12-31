import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { allClips, bridge, callBridge, createProject, exportTimeline, launchApp, newUserDataDir, openProject, peakDb, probe, seconds } from './support';

/** The browser inside the app makes up these devices. A real camera, microphone or screen is never opened. */
const args = ['--use-fake-device-for-media-stream'];
let app: ElectronApplication;
let page: Page;
test.afterEach(async () => {
  await app.close();
});
const dialog = () => page.getByRole('dialog', { name: 'Record video' });
const press = (name: string) => dialog().getByRole('button', { name, exact: true }).click();
const record = () => page.getByRole('region', { name: 'Media', exact: true }).getByRole('button', { name: 'Record', exact: true }).click();

/**
 * Remembers what is given out, and puts drawings in the place of the screen and the camera. The camera that Chromium makes
 * up stops after a picture or two on some computers, also on an empty page, so it only shows here that the app allows one.
 */
async function watchDevices(): Promise<void> {
  await page.evaluate(() => {
    const scope = window as unknown as { given: MediaStreamTrack[]; asked: unknown[] };
    scope.given = [];
    scope.asked = [];
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (want) => {
      const stream = await real({ audio: true });
      if (want?.video) {
        // Pictures that do not depend on the window being visible, like those of a camera.
        const Drawn = (window as unknown as { MediaStreamTrackGenerator: new (options: { kind: 'video' }) => MediaStreamTrack & { writable: WritableStream<VideoFrame> } }).MediaStreamTrackGenerator;
        const track = new Drawn({ kind: 'video' });
        const writer = track.writable.getWriter();
        const canvas = new OffscreenCanvas(1280, 720);
        const context = canvas.getContext('2d')!;
        const timer = setInterval(() => {
          if (track.readyState === 'ended') return clearInterval(timer);
          context.fillStyle = `hsl(${(performance.now() / 10) % 360} 80% 50%)`;
          context.fillRect(0, 0, 1280, 720);
          const frame = new VideoFrame(canvas, { timestamp: performance.now() * 1000 });
          writer.write(frame).catch(() => frame.close());
        }, 33);
        stream.addTrack(track);
      }
      scope.given.push(...stream.getTracks());
      return stream;
    };
    navigator.mediaDevices.getDisplayMedia = async (want) => {
      scope.asked.push(want?.audio);
      const canvas = document.createElement('canvas');
      Object.assign(canvas, { width: 1281, height: 719 });
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#f08020';
      context.fillRect(0, 0, 1281, 719);
      const stream = canvas.captureStream(30);
      scope.given.push(...stream.getTracks());
      return stream;
    };
  });
}
const live = () => page.evaluate(() => (window as unknown as { given: MediaStreamTrack[] }).given.filter((track) => track.readyState === 'live').length);

async function start(name: string): Promise<{ dir: string; projectId: string }> {
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir, { args }));
  const { projectId } = await createProject(app, page, name);
  await openProject(page, name);
  await watchDevices();
  await record();
  return { dir, projectId };
}

test('films with the camera, also while the app is minimised, and exports it', async () => {
  const { dir, projectId } = await start('Film');
  await expect(dialog().getByLabel('Camera view')).toBeVisible();
  await dialog().getByLabel('Shape').selectOption('9:16');
  await dialog().getByLabel('Countdown').selectOption('0');
  await press('Record');
  await expect(dialog().getByText('Recording', { exact: true })).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.minimize());
  await page.waitForTimeout(3000);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.restore());
  await press('Stop');
  await expect(dialog().getByLabel('Your recording')).toBeVisible();
  expect(await live()).toBe(0);
  await expect.poll(() => dialog().getByLabel('Your recording').evaluate((video) => (video as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
  await press('Keep and add to the timeline');
  await expect(page.getByText('Recording added to the timeline.')).toBeVisible({ timeout: 60_000 });
  expect(await readdir(join(dir, 'recordings', projectId, 'unfinished'))).toEqual([]);
  const [clip] = allClips(await bridge(page, 'getLocalProjectContent', projectId));
  expect(seconds(clip!.duration)).toBeGreaterThan(2.7);
  const [asset] = await bridge(page, 'listLocalMedia', projectId);
  expect(asset).toMatchObject({ fileName: 'Camera 1.mp4', frameRate: '30', codec: 'h264' });
  expect(asset!.width! / asset!.height!).toBeCloseTo(9 / 16, 1);
  const out = join(dir, 'out.mp4');
  await exportTimeline(app, page, projectId, out);
  expect((await probe(out)).duration).toBeCloseTo(seconds(clip!.duration), 0);
  expect(await peakDb(out)).toBeGreaterThan(-40);
});

test('a recording is offered again after the app was closed in the middle of it', async () => {
  const { dir, projectId } = await start('Cut off');
  await dialog().getByLabel('Countdown').selectOption('0');
  await press('Record');
  await page.waitForTimeout(3500);
  app.process().kill('SIGKILL');
  await app.close().catch(() => undefined);
  ({ app, page } = await launchApp(dir, { args }));
  await openProject(page, 'Cut off');
  const offer = page.getByRole('dialog', { name: 'A recording was not finished' });
  await offer.getByRole('button', { name: 'Keep it' }).click();
  await expect(page.getByText('Recording added to the timeline.')).toBeVisible({ timeout: 60_000 });
  expect(seconds(allClips(await bridge(page, 'getLocalProjectContent', projectId))[0]!.duration)).toBeGreaterThan(1.5);
});

test('records a chosen window with the camera on top, and nothing that was not chosen', async () => {
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir, { args }));
  // Before anything else: the list of screens is made up, so that no picture of this computer is taken.
  await app.evaluate(({ desktopCapturer, nativeImage }) => {
    desktopCapturer.getSources = (async () => [{ id: 'window:1:0', name: 'Notes', thumbnail: nativeImage.createEmpty(), display_id: '', appIcon: null }]) as unknown as typeof desktopCapturer.getSources;
  });
  const { projectId } = await createProject(app, page, 'Tutorial');
  await openProject(page, 'Tutorial');
  // Without a choice in the app the real request is refused.
  const refused = await page.evaluate(() => navigator.mediaDevices.getDisplayMedia({ video: true }).then((stream) => (stream.getTracks().forEach((track) => track.stop()), 'given'), (error: Error) => error.name));
  expect(refused).not.toBe('given');
  // The camera and the microphone are allowed for the window of the app.
  const allowed = await page.evaluate(() => navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then((stream) => (stream.getTracks().forEach((track) => track.stop()), 'given'), (error: Error) => error.name));
  expect(allowed).not.toBe('NotAllowedError');
  await watchDevices();
  await record();
  await press('Screen or window');
  await dialog().getByLabel('Put my camera in a corner').check();
  await dialog().getByLabel('Record the sound of the computer').check();
  await dialog().getByLabel('Countdown').selectOption('0');
  await dialog().getByRole('region', { name: 'Windows' }).getByRole('button', { name: 'Notes' }).click();
  await expect(dialog().getByLabel('Screen view')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { asked: unknown[] }).asked)).toEqual([true]);
  // The drawing has no sound, and the window must say so.
  await expect(dialog().getByTestId('system-sound')).toContainText('NOT recorded');
  await press('Record');
  await page.waitForTimeout(3000);
  await press('Stop');
  await press('Keep and add to the timeline');
  await expect(page.getByText('Recording added to the timeline.')).toBeVisible({ timeout: 90_000 });
  expect(await live()).toBe(0);
  const clips = allClips(await bridge(page, 'getLocalProjectContent', projectId));
  expect(clips).toHaveLength(2);
  expect(clips.filter((clip) => clip.effects?.layout)).toHaveLength(1);
  // A still screen gives one picture, and still the recording lasts as long as it did.
  for (const clip of clips) expect(seconds(clip.duration)).toBeGreaterThan(2.7);
  const bad = await page.evaluate(
    (id) => (window as unknown as { acp: { recording: { begin: (...a: unknown[]) => Promise<void> } } }).acp.recording.begin(id, '../../x', []).then(() => '', (error: Error) => error.message),
    projectId,
  );
  expect(bad).toContain('Invalid recording');
  expect((await callBridge(page, 'listLocalMedia', projectId)).value).toHaveLength(2);
});
