import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, ffmpeg, importFiles, openEditor, timeline, workFolder } from './support';

test('the cuts of a finished video are found on the exact frame and split in one step', async ({ page }) => {
  const dir = await workFolder();
  const shots = [
    ['testsrc2=s=640x360:r=30', 43],
    ['mandelbrot=s=640x360:r=30:start_scale=1.5', 60],
    ['smptebars=s=640x360:r=30', 20],
    // The same place filmed closer, as in a video of somebody talking.
    ['smptebars=s=640x360:r=30,crop=426:240,scale=640:360', 47],
  ] as const;
  await ffmpeg(
    ...shots.flatMap(([source]) => ['-f', 'lavfi', '-i', source]),
    '-filter_complex',
    `${shots.map(([, frames], i) => `[${i}]trim=end_frame=${frames},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[v${i}]`).join(';')};${shots.map((_, i) => `[v${i}]`).join('')}concat=n=${shots.length}[v]`,
    '-map', '[v]', '-c:v', 'libx264', join(dir, 'finished.mp4'),
  );
  await openEditor(page);
  await createProject(page, 'Finished');
  await importFiles(page, [join(dir, 'finished.mp4')]);
  await addToTimeline(page, 'finished.mp4');
  await timeline(page).locator('.timeline-clip').first().click();
  const search = async () => {
    await timeline(page).getByRole('button', { name: 'More for clips' }).click();
    await page.getByRole('menuitem', { name: 'Find the cuts in this video' }).click();
    return page.getByRole('dialog', { name: 'Find the cuts in this video' });
  };
  const dialog = await search();
  await expect(dialog.getByText('3 cuts were found.')).toBeVisible({ timeout: 90_000 });
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'cuts.png') });
  await dialog.getByRole('button', { name: 'Split at all 3' }).click();
  const clips = timeline(page).locator('.timeline-clip');
  await expect(clips).toHaveCount(4);
  // 43, 103 and 123 frames.
  for (const time of ['00:00:00:00', '00:00:01:13', '00:00:03:13', '00:00:04:03']) await expect(timeline(page).getByRole('button', { name: new RegExp(`starts at ${time}`) })).toBeVisible();

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(clips).toHaveCount(1);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(clips).toHaveCount(4);
  await clips.first().click();
  await expect((await search()).getByText('No cuts were found.')).toBeVisible({ timeout: 90_000 });
});
