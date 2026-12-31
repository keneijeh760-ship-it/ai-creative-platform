import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, makeCountedVideo, openEditor, probe, readBeeps, readCounters, readPixels, seek, timeline, workFolder } from './support';

test('speed and held frames show the same frames in the preview and the file, and sound stays in step', async ({ page }) => {
  const dir = await workFolder();
  await openEditor(page);
  await createProject(page, 'Speed');
  await importFiles(page, [await makeCountedVideo(join(dir, 'count.mp4'), 6)]);
  await addToTimeline(page, 'count.mp4');
  await addToTimeline(page, 'count.mp4');
  const clips = timeline(page).getByRole('button', { name: /^count\.mp4, starts at/ });
  await expect(clips).toHaveCount(2);
  const speed = page.getByRole('group', { name: 'Speed', exact: true });

  await clips.first().click();
  await speed.getByRole('button', { name: '2x' }).click();
  await expect(timeline(page).getByRole('button', { name: /starts at 00:00:03:00/ })).toBeVisible();
  await timeline(page).getByRole('button', { name: /starts at 00:00:03:00/ }).click();
  await speed.getByRole('button', { name: '0.5x' }).click();
  await expect(timeline(page).getByText('0.5x')).toBeVisible();

  // Hold the frame one second in, which is source frame 60 of the faster clip.
  await clips.first().click();
  await seek(page, 30);
  await page.getByRole('button', { name: 'Hold this frame' }).click();
  await expect(clips).toHaveCount(4);
  await expect(timeline(page).getByText('Still', { exact: true })).toBeVisible();
  await expect(timeline(page).getByRole('button', { name: /starts at 00:00:04:15/ })).toBeVisible();
  await page.screenshot({ path: join(dir, 'app-speed.png') });

  const source = (frame: number) => (frame < 30 ? frame * 2 : frame < 75 ? 60 : frame < 135 ? 60 + (frame - 75) * 2 : Math.min(179, Math.floor((frame - 135) / 2)));
  const times = [12, 50, 100, 171];
  for (const frame of times) {
    await seek(page, frame);
    await page.waitForTimeout(500);
    await page.getByTestId('program-stage').screenshot({ path: join(dir, `preview-${frame}.png`) });
  }
  const target = join(dir, 'export.mp4');
  const dialog = await exportVideo(page, target);
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
  // The sound of the test file is a moment longer than its picture, and half speed doubles that.
  const frames = (await probe(target)).video!.frames;
  expect(frames).toBeGreaterThanOrEqual(135 + 360);
  expect(frames).toBeLessThanOrEqual(135 + 363);
  const shown = await readCounters(target);
  // The clips do not start exactly on a frame, so the newest source frame can be the one before,
  // and the frame at the last join still belongs to the clip before it.
  expect(shown.map((value, frame) => (frame === 135 || Math.abs(value - source(frame)) <= 1 ? null : [frame, value, source(frame)])).filter(Boolean)).toEqual([]);

  for (const frame of times) {
    const still = join(dir, `export-${frame}.png`);
    await ffmpeg('-i', target, '-vf', `select=eq(n\\,${frame})`, '-frames:v', '1', still);
    const [a, b] = await Promise.all([readPixels(join(dir, `preview-${frame}.png`)), readPixels(still)]);
    const bits = (pixels: Buffer) => Array.from({ length: 10 }, (_, bit) => pixels[(10 * 320 + bit * 32 + 16) * 3]! > 128);
    expect(bits(a), `frame ${frame}`).toEqual(bits(b));
  }

  // One beep for every second of the source: at 0, 0.5 (then the held frame), and every 2 seconds in the slow part.
  const wanted = [0, 0.5, 2.5, 3, 3.5, 4, 4.5, 6.5, 8.5, 10.5, 12.5, 14.5];
  // The held frame cuts in exactly where a beep starts, so its first few milliseconds may be heard.
  const heard = (await readBeeps(target)).filter((at) => Math.abs(at - 1) > 0.02);
  expect(heard).toHaveLength(wanted.length);
  heard.forEach((at, i) => expect(Math.abs(at - wanted[i]!), `beep ${i}`).toBeLessThan(0.05));

  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(timeline(page).getByRole('button', { name: /starts at 00:00:06:00/ })).toBeVisible();
});
