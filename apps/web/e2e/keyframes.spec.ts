import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, openEditor, readPixels, seek, timeline, workFolder } from './support';

test('a picture moves between its keyframes, the same in the preview and the file', async ({ page }) => {
  const dir = await workFolder();
  const tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'];
  await ffmpeg('-f', 'lavfi', '-i', 'smptebars=size=1280x720:rate=30:duration=3', '-vf', 'scale=out_color_matrix=bt709', ...tags, join(dir, 'bars.mp4'));
  await openEditor(page);
  await createProject(page, 'Keys');
  await importFiles(page, [join(dir, 'bars.mp4')]);
  await addToTimeline(page, 'bars.mp4');
  const clip = timeline(page).getByRole('button', { name: /^bars\.mp4, starts at/ });
  await clip.click();
  const change = async (label: string, value: string) => {
    const field = page.getByRole('textbox', { name: label }).first();
    await field.fill(value);
    await field.press('Enter');
    // The arrow keys move the playhead again once the field is left.
    await field.blur();
  };
  await seek(page, 10);
  await page.getByRole('button', { name: 'Add keyframe' }).click();
  await expect(page.getByRole('button', { name: 'Remove keyframe' })).toBeVisible();
  await change('Size', '30');
  await change('Across', '20');
  await seek(page, 60);
  await expect(page.getByRole('button', { name: 'Add keyframe' })).toBeVisible();
  // A change away from a key makes a new one.
  await change('Across', '75');
  await expect(page.getByRole('button', { name: 'Remove keyframe' })).toBeVisible();
  await change('Size', '80');
  await change('Opacity', '50');
  await expect(clip.locator('.tl-key')).toHaveCount(2);
  await page.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Across' }).first()).toHaveValue(/^20/);
  await page.screenshot({ path: join(dir, 'app-keys.png') });

  const times = [5, 25, 40, 55, 80];
  for (const frame of times) {
    await seek(page, frame);
    await page.waitForTimeout(500);
    await page.getByTestId('program-stage').screenshot({ path: join(dir, `preview-${frame}.png`) });
  }
  const target = join(dir, 'export.mp4');
  const dialog = await exportVideo(page, target);
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
  for (const frame of times) {
    const still = join(dir, `export-${frame}.png`);
    await ffmpeg('-i', target, '-vf', `select=eq(n\\,${frame}),scale=in_color_matrix=bt709`, '-frames:v', '1', still);
    const [a, b] = await Promise.all([readPixels(join(dir, `preview-${frame}.png`)), readPixels(still)]);
    const off = a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length;
    expect.soft(off, `frame ${frame}`).toBeLessThan(3);
  }

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await seek(page, 60);
  await expect(page.getByRole('textbox', { name: 'Opacity' }).first()).toHaveValue(/^100/);
});
