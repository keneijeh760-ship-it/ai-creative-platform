import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, media, openEditor, readPixels, timeline, workFolder } from './support';

test('a sound effect and a look reach the exported video', async ({ page }) => {
  const dir = await workFolder();
  const source = join(dir, 'silent.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'color=c=red:size=640x360:rate=30:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source);
  await openEditor(page);
  await createProject(page, 'Sounds');
  await importFiles(page, [source]);
  await addToTimeline(page, 'silent.mp4');
  await media(page).getByRole('button', { name: 'Sounds' }).click();
  await media(page).getByRole('button', { name: 'Add Ding at the playhead' }).click();
  await expect(timeline(page).locator('.timeline-clip.is-audio')).toHaveCount(1);
  await timeline(page).locator('.timeline-clip.is-video').first().click();
  await page.getByRole('group', { name: 'Looks' }).getByRole('button', { name: 'Black and white' }).click();
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'web-sounds.png') });

  const out = join(dir, 'out.mp4');
  await exportVideo(page, out);
  const [r, g, b] = await readPixels(out);
  expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThan(12);
  const level = await ffmpeg('-i', out, '-af', 'volumedetect', '-vn', '-f', 'null', '-');
  expect(Number(/max_volume: (-?[\d.]+) dB/.exec(level)?.[1])).toBeGreaterThan(-20);
});
