import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { SPEED_CURVES, timeMap } from '../../../packages/media-local/src/speed-curve';
import { addToTimeline, createProject, exportVideo, importFiles, makeCountedVideo, openEditor, probe, readBeeps, readCounters, timeline, workFolder } from './support';

test('a clip follows a speed curve, plays backwards, and goes back to normal', async ({ page }) => {
  test.setTimeout(400_000);
  const dir = await workFolder();
  const file = await makeCountedVideo(join(dir, 'counted.mp4'), 4);
  await openEditor(page);
  await createProject(page, 'Curves');
  await importFiles(page, [file]);
  await addToTimeline(page, 'counted.mp4');
  await timeline(page).getByText('counted.mp4').first().click();

  const use = page.getByRole('button', { name: 'Use this speed' });
  await expect(use).toBeDisabled();
  const preset = SPEED_CURVES[0]!;
  await page.getByRole('button', { name: preset.label, exact: true }).click();
  await page.locator('.ed-curve', { has: use }).screenshot({ path: test.info().outputPath('curve.png') });
  await use.click();
  await expect(timeline(page).getByText('Curve', { exact: true })).toBeVisible({ timeout: 90_000 });
  // The sound ends a little after the last picture, which stays until then.
  const seconds = (await probe(file)).duration;
  const map = timeMap({ fromSeconds: 0, seconds, points: preset.points });
  await exportVideo(page, join(dir, 'curve.mp4'));
  const curved = await readCounters(join(dir, 'curve.mp4'));
  expect(Math.abs(curved.length - map.seconds * 30)).toBeLessThan(1.6);
  curved.forEach((value, frame) => expect(Math.abs(value - Math.min(119, map.sourceAt(frame / 30) * 30)), `frame ${frame}`).toBeLessThan(1.6));
  const beeps = await readBeeps(join(dir, 'curve.mp4'));
  [1, 2, 3].forEach((second) => expect(Math.min(...beeps.map((beep) => Math.abs(beep - map.copyAt(second)))), `beep ${second}`).toBeLessThan(0.05));
  await page.keyboard.press('Escape');

  await timeline(page).getByText('Curve', { exact: true }).click();
  await page.getByRole('button', { name: 'Even', exact: true }).click();
  await page.getByLabel('Play backwards').check();
  await use.click();
  await expect(timeline(page).getByText('Backwards', { exact: true })).toBeVisible({ timeout: 90_000 });
  await exportVideo(page, join(dir, 'back.mp4'));
  const back = await readCounters(join(dir, 'back.mp4'));
  expect(Math.abs(back.length - seconds * 30)).toBeLessThan(1.6);
  back.forEach((value, frame) => expect(Math.abs(value - Math.min(119, seconds * 30 - 1 - frame)), `frame ${frame}`).toBeLessThan(1.6));
  await page.keyboard.press('Escape');

  await timeline(page).getByText('Backwards', { exact: true }).click();
  await page.getByLabel('Play backwards').uncheck();
  await page.getByRole('button', { name: 'Back to normal' }).click();
  await expect(timeline(page).getByText('Backwards', { exact: true })).toHaveCount(0);
  await expect(use).toBeDisabled();
});
