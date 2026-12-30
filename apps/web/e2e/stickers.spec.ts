import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709 } from './engines';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, media, openEditor, readPixels, seek, timeline, workFolder } from './support';

test('a sticker goes on top in one step, and a template gives the whole video a style', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg('-f', 'lavfi', '-i', 'smptebars=size=1280x720:rate=30:duration=4', '-vf', 'scale=out_color_matrix=bt709', ...BT709, join(dir, 'bars.mp4'));
  await openEditor(page);
  await createProject(page, 'Stickers');
  await importFiles(page, [join(dir, 'bars.mp4')]);
  await addToTimeline(page, 'bars.mp4');
  await addToTimeline(page, 'bars.mp4');
  await seek(page, 10);
  await media(page).getByRole('button', { name: 'Stickers', exact: true }).click();
  await media(page).getByRole('button', { name: 'Add Star sticker' }).click();
  const sticker = timeline(page).getByRole('button', { name: /^Star sticker\.png, starts at/ });
  await expect(sticker).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'Size' }).first()).toHaveValue(/^30/);
  await page.screenshot({ path: join(dir, 'app-stickers.png') });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(sticker).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(sticker).toHaveCount(1);

  await media(page).getByRole('button', { name: 'Templates', exact: true }).click();
  await media(page).getByRole('button', { name: 'Use Product' }).click();
  await expect(page.getByText('Product is on your video.')).toBeVisible();
  await media(page).getByRole('button', { name: 'Use Film' }).click();
  await expect(page.getByText('Film is on your video.')).toBeVisible();
  await media(page).getByRole('button', { name: 'Text', exact: true }).click();
  await expect(media(page).getByRole('region', { name: 'Text on the video' }).getByRole('button')).toHaveText(['A short film', 'The end']);
  await page.waitForTimeout(1500);
  const frames = [30, 125, 220];
  for (const frame of frames) {
    await seek(page, frame);
    await page.waitForTimeout(700);
    await page.getByTestId('program-stage').screenshot({ path: join(dir, `preview-${frame}.png`) });
  }
  await media(page).getByRole('button', { name: 'Templates', exact: true }).click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(dir, 'app-templates.png') });
  await exportVideo(page, join(dir, 'export.mp4'));
  for (const frame of frames) {
    const still = join(dir, `export-${frame}.png`);
    await ffmpeg('-i', join(dir, 'export.mp4'), '-vf', `select=eq(n\\,${frame}),scale=in_color_matrix=bt709`, '-frames:v', '1', still);
    const [a, b] = await Promise.all([readPixels(join(dir, `preview-${frame}.png`)), readPixels(still)]);
    expect.soft(a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length, `frame ${frame}`).toBeLessThan(3);
  }
  console.warn(dir);
});
