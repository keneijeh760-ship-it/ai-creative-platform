import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { SPEED_CURVES, timeMap } from '../../../packages/media-local/src/speed-curve';
import { runBinary } from '../../../packages/media-local/src/ffmpeg';
import { allClips, bridge, callBridge, createProject, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject, seconds } from './support';

let app: ElectronApplication;
let page: Page;
test.afterEach(async () => {
  await app.close();
});

/** Brightness of every frame. */
async function levels(path: string): Promise<number[]> {
  const { stdout } = await runBinary('ffmpeg', ['-v', 'error', '-i', path, '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', 'pipe:1'], {});
  return [...stdout];
}

test('a clip follows a speed curve and plays backwards, also after a restart', async () => {
  test.setTimeout(300_000);
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  const ramp = join(dir, 'ramp.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'color=c=white:s=640x360:r=30:d=4,fade=in:0:120', '-f', 'lavfi', '-i', 'sine=440:d=4', '-c:v', 'mpeg4', '-q:v', '2', '-c:a', 'aac', ramp);
  const { projectId, assets } = await createProject(app, page, 'Curves', [ramp]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Curves');
  await page.locator('.timeline-clip').first().click();

  const preset = SPEED_CURVES[0]!;
  await page.getByRole('button', { name: preset.label, exact: true }).click();
  await page.getByRole('button', { name: 'Use this speed' }).click();
  await expect(page.locator('.tl-speed', { hasText: 'Curve' }).first()).toBeVisible({ timeout: 90_000 });
  const read = async () => allClips(await bridge(page, 'getLocalProjectContent', projectId));
  const length = timeMap({ fromSeconds: 0, seconds: 4, points: preset.points }).seconds;
  for (const clip of await read()) expect(seconds(clip.duration)).toBeCloseTo(length, 1);

  await app.close();
  ({ app, page } = await launchApp(dir));
  await openProject(page, 'Curves');
  await page.locator('.timeline-clip').first().click();
  await page.getByRole('button', { name: 'Even', exact: true }).click();
  await page.getByLabel('Play backwards').check();
  await page.getByRole('button', { name: 'Use this speed' }).click();
  await expect(page.locator('.tl-speed', { hasText: 'Backwards' }).first()).toBeVisible({ timeout: 90_000 });
  for (const clip of await read()) expect(clip.effects?.retimed).toEqual({ assetId: assets[0]!.id, fromSeconds: 0, seconds: expect.closeTo(4, 1), backwards: true });
  const out = join(dir, 'out.mp4');
  await exportTimeline(app, page, projectId, out);
  const shown = await levels(out);
  expect(Math.abs(shown.length - 120)).toBeLessThan(3);
  expect(shown[0]).toBeGreaterThan(240);
  expect(shown.at(-1)).toBeLessThan(6);
  expect(shown.every((level, i) => i === 0 || level <= shown[i - 1]! + 1)).toBe(true);

  const bad = await callBridge(page, 'retimeLocalMedia', projectId, { assetId: assets[0]!.id, retiming: { fromSeconds: 0, seconds: 9999, backwards: true }, frameRate: { numerator: 30, denominator: 1 } });
  expect(bad.error).toMatch(/5 minutes/);
});
