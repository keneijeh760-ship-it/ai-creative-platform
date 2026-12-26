import { join } from 'node:path';
import { type ElectronApplication, type Page, expect, test } from '@playwright/test';
import {
  at,
  bridge,
  createProject,
  launchApp,
  makeVideo,
  newUserDataDir,
  openProject,
  programMonitor,
} from './support';

/** The program monitor must show the real frame under the playhead, and playback must be real playback. */

let app: ElectronApplication;
let page: Page;

test.beforeEach(async () => {
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  const { projectId, assets } = await createProject(app, page, 'Playback', [
    await makeVideo(join(dir, 'clip.mp4'), 8),
  ]);
  // Timeline 0 to 5 s shows source 2 to 7 s, so a monitor that ignores the in point is caught.
  await bridge(page, 'addLocalClip', projectId, {
    assetId: assets[0]!.id,
    trackKind: 'VIDEO',
    start: at(0),
    inPoint: at(2),
    outPoint: at(7),
    duration: at(5),
  });
  await openProject(page, 'Playback');
});
test.afterEach(async () => {
  await app.close();
});

/** State of the visible video in the program monitor. More than one element may exist when clips are preloaded. */
async function monitorState(): Promise<{
  time: number;
  ready: number;
  paused: boolean;
  muted: boolean;
  seeking: boolean;
}> {
  const video = programMonitor(page).locator('video').filter({ visible: true }).first();
  return video.evaluate((el: HTMLVideoElement) => ({
    time: el.currentTime,
    ready: el.readyState,
    paused: el.paused,
    muted: el.muted,
    seeking: el.seeking,
  }));
}

const playhead = () => programMonitor(page).getByRole('slider', { name: 'Playhead position' });

async function seekTo(seconds: number): Promise<void> {
  await playhead().evaluate((input: HTMLInputElement, value) => {
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, seconds);
  await expect
    .poll(async () => Math.abs((await monitorState()).time - (seconds + 2)), { timeout: 5_000 })
    .toBeLessThan(0.1);
  await expect.poll(async () => (await monitorState()).seeking).toBe(false);
}

test('moving the playhead seeks the program monitor to the matching source frame', async () => {
  await expect.poll(async () => (await monitorState()).ready).toBeGreaterThanOrEqual(2);
  const video = programMonitor(page).locator('video').filter({ visible: true }).first();
  await seekTo(1);
  const early = await video.screenshot();
  await seekTo(4);
  const late = await video.screenshot();
  expect(early.equals(late)).toBe(false);
  await seekTo(1);
  expect((await monitorState()).ready).toBeGreaterThanOrEqual(2);
});

test('play runs the video with sound, and pause stops it', async () => {
  await expect.poll(async () => (await monitorState()).ready).toBeGreaterThanOrEqual(2);
  const monitor = programMonitor(page);
  await monitor.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await monitorState()).paused).toBe(false);
  const first = (await monitorState()).time;
  await page.waitForTimeout(1000);
  const second = await monitorState();
  expect(second.time - first).toBeGreaterThan(0.5);
  expect(second.time - first).toBeLessThan(2);
  expect(second.muted).toBe(false);
  // Chromium's own answer to whether this page is making sound, after the preview gain stage.
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.isCurrentlyAudible()),
    )
    .toBe(true);
  await monitor.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(async () => (await monitorState()).paused).toBe(true);
  const stopped = (await monitorState()).time;
  await page.waitForTimeout(400);
  expect(Math.abs((await monitorState()).time - stopped)).toBeLessThan(0.05);
});

test('playback stops at the end of the timeline', async () => {
  await seekTo(4);
  await programMonitor(page).getByRole('button', { name: 'Play', exact: true }).click();
  await expect(programMonitor(page).getByRole('button', { name: 'Play', exact: true })).toBeVisible({
    timeout: 6_000,
  });
  expect(Number(await playhead().inputValue())).toBeCloseTo(5, 1);
  const videos = await programMonitor(page)
    .locator('video')
    .evaluateAll((all: HTMLVideoElement[]) => all.map((el) => ({ paused: el.paused, time: el.currentTime })));
  expect(videos.every((video) => video.paused && video.time < 7.2)).toBe(true);
});
