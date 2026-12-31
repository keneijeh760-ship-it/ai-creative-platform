import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709 } from './engines';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, openEditor, probe, readPixels, seek, workFolder } from './support';

test('the preview plays small copies with the same picture, and the export reads the original', async ({ page }) => {
  const dir = await workFolder();
  // Upright and without a color standard, as many phones and apps save it. A copy that names the wrong one looks different.
  await ffmpeg('-f', 'lavfi', '-i', 'smptebars=size=1080x1920:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-vf', 'scale=out_color_matrix=bt709', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'tall.mp4'));
  await ffmpeg('-f', 'lavfi', '-i', 'color=c=red:size=640x360:rate=30:duration=2', ...BT709, join(dir, 'little.mp4'));
  await openEditor(page);
  await createProject(page, 'Smooth');
  await importFiles(page, [join(dir, 'tall.mp4'), join(dir, 'little.mp4')]);
  await addToTimeline(page, 'tall.mp4');
  await seek(page, 40);
  const stage = page.getByTestId('program-stage');
  const video = stage.locator('video').first();
  const width = () => video.evaluate((node) => (node as HTMLVideoElement).videoWidth);
  await expect.poll(width).toBe(1080);
  await page.waitForTimeout(700);
  await stage.screenshot({ path: join(dir, 'full.png') });

  const quality = page.getByRole('button', { name: 'Preview quality' });
  await quality.click();
  await page.getByRole('menuitemradio', { name: /^Smooth/ }).or(page.getByRole('menuitemcheckbox', { name: /^Smooth/ })).or(page.getByRole('menuitem', { name: /^Smooth/ })).click();
  await expect.poll(width, { timeout: 90_000 }).toBe(540);
  await expect(quality).toHaveText('Smooth');
  await page.waitForTimeout(1000);
  expect(await video.evaluate((node) => Math.round((node as HTMLVideoElement).currentTime * 30))).toBe(40);
  expect(await video.evaluate((node) => (node as HTMLVideoElement).duration)).toBeCloseTo(4, 0);
  await stage.screenshot({ path: join(dir, 'small.png') });
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'smooth.png') });
  const [full, small] = await Promise.all(['full.png', 'small.png'].map((name) => readPixels(join(dir, name), true)));
  expect(full!.reduce((sum, value, i) => sum + Math.abs(value - small![i]!), 0) / full!.length).toBeLessThan(2);

  // The choice and the copy are still there after a reload.
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await page.reload();
  await page.getByText('Smooth', { exact: true }).first().click();
  await expect.poll(width).toBe(540);
  await exportVideo(page, join(dir, 'out.mp4'));
  expect((await probe(join(dir, 'out.mp4'))).video).toMatchObject({ width: 1920, height: 1080 });
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Preview quality' }).click();
  await page.getByText('Full picture', { exact: true }).click();
  await expect.poll(width).toBe(1080);
});

test('the export shows the original when the small copy shows something else', async ({ page }) => {
  const dir = await workFolder();
  for (const color of ['red', 'blue']) await ffmpeg('-f', 'lavfi', '-i', `color=c=${color}:size=1280x720:rate=30:duration=2`, ...BT709, join(dir, `${color}.mp4`));
  await openEditor(page);
  await createProject(page, 'Original');
  await importFiles(page, [join(dir, 'red.mp4')]);
  await addToTimeline(page, 'red.mp4');
  const video = page.getByTestId('program-stage').locator('video').first();
  const width = () => video.evaluate((node) => (node as HTMLVideoElement).videoWidth);
  await page.getByRole('button', { name: 'Preview quality' }).click();
  await page.getByText(/^Smooth, with/).click();
  await expect.poll(width, { timeout: 90_000 }).toBe(960);
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  // Puts the blue video where the copy of the red one is.
  await page.evaluate(async (data) => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('small');
    const names: string[] = [];
    for await (const name of (folder as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name);
    if (names.length !== 1) throw new Error(`One copy expected, not ${names.length}`);
    const file = await (await folder.getFileHandle(names[0]!)).createWritable();
    await file.write(Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0)));
    await file.close();
  }, (await readFile(join(dir, 'blue.mp4'))).toString('base64'));
  await page.reload();
  await page.getByText('Original', { exact: true }).first().click();
  const middle = async (path: string) => [...(await readPixels(path)).subarray((60 * 320 + 160) * 3, (60 * 320 + 160) * 3 + 3)];
  // The preview does play the changed copy, so the test would notice if the export did too.
  await expect
    .poll(async () => {
      await page.getByTestId('program-stage').screenshot({ path: join(dir, 'preview.png') });
      const [r, , b] = await middle(join(dir, 'preview.png'));
      return b! > 180 && r! < 60;
    })
    .toBe(true);
  await exportVideo(page, join(dir, 'out.mp4'));
  await ffmpeg('-i', join(dir, 'out.mp4'), '-frames:v', '1', join(dir, 'out.png'));
  const [r, , b] = await middle(join(dir, 'out.png'));
  expect(r).toBeGreaterThan(180);
  expect(b).toBeLessThan(60);
});
