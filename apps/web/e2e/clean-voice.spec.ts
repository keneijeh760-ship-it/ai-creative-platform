import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, media, openEditor, timeline, workFolder } from './support';

test('background noise is reduced in the export, and comes back with undo', async ({ page }) => {
  const dir = await workFolder();
  const voice = "0.25*lt(mod(t,2),1.4)*(sin(2*PI*150*t+4*sin(6*t))+0.6*sin(2*PI*300*t+8*sin(6*t))+0.4*sin(2*PI*600*t+16*sin(6*t)))*abs(sin(9*t))";
  await ffmpeg(
    ...['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=6', '-f', 'lavfi', '-i', `aevalsrc='${voice}+0.03*(random(0)-0.5)':s=44100:d=6`],
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', join(dir, 'talk.mp4')],
  );
  await openEditor(page);
  await createProject(page, 'Quiet please');
  await importFiles(page, [join(dir, 'talk.mp4')]);
  await addToTimeline(page, 'talk.mp4');
  await timeline(page).locator('.timeline-clip').first().click();
  await page.getByRole('tab', { name: 'Audio', exact: true }).last().click();
  const box = page.getByRole('checkbox', { name: 'Reduce background noise' });
  await box.check();
  await expect(box).toBeEnabled({ timeout: 60_000 });
  await expect(box).toBeChecked();
  await expect(media(page).getByRole('button', { name: /^talk \(clean voice\)\.wav,/ })).toBeVisible();
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();

  const level = async (file: string, from: number, seconds: number) => {
    const log = await ffmpeg('-ss', String(from), '-t', String(seconds), '-i', file, '-af', 'volumedetect', '-f', 'null', '-');
    return Number(/mean_volume: (-?[\d.]+)/.exec(log)![1]);
  };
  const source = join(dir, 'talk.mp4');
  const out = join(dir, 'out.mp4');
  await (await exportVideo(page, out)).getByRole('button', { name: 'Close' }).first().click();
  expect((await level(source, 3.5, 0.4)) - (await level(out, 3.5, 0.4))).toBeGreaterThan(12);
  expect(Math.abs((await level(source, 2, 1.3)) - (await level(out, 2, 1.3)))).toBeLessThan(1.5);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(box).not.toBeChecked();
});
