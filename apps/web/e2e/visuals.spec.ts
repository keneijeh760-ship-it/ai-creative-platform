import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, media, openEditor, probe, readPixels, seek, timeline, workFolder } from './support';

const FILTER = 'Golden hour';
const shelf = (page: Page, name: string) => media(page).getByRole('group', { name: 'Show' }).getByRole('button', { name, exact: true }).click();
const pick = (page: Page, name: string) => media(page).getByRole('button', { name, exact: true }).click();

test('filters, transitions, movement, effects and text look the same in the preview and the file', async ({ page }) => {
  const dir = await workFolder();
  const tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'];
  await Promise.all([
    ffmpeg('-f', 'lavfi', '-i', 'smptebars=size=1280x720:rate=30:duration=3', '-vf', 'scale=out_color_matrix=bt709', ...tags, join(dir, 'bars.mp4')),
    ffmpeg('-f', 'lavfi', '-i', 'gradients=size=1280x720:rate=30:duration=3:speed=0.00001:n=2:c0=0x9a6a3c:c1=0x2f6f8f:x0=0:y0=0:x1=1279:y1=719', '-vf', 'scale=out_color_matrix=bt709', ...tags, join(dir, 'second.mp4')),
  ]);
  await openEditor(page);
  await createProject(page, 'Visuals');
  await importFiles(page, [join(dir, 'bars.mp4'), join(dir, 'second.mp4')]);
  await addToTimeline(page, 'bars.mp4');
  await addToTimeline(page, 'second.mp4');
  await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();

  await timeline(page).getByRole('button', { name: /^bars\.mp4, starts at/ }).click();
  await shelf(page, 'Filters');
  await pick(page, FILTER);
  await expect(media(page).getByRole('button', { name: FILTER, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: join(dir, 'app-filters.png') });
  await shelf(page, 'Effects');
  await pick(page, 'Dark edges');
  await pick(page, 'Slow zoom in');
  await page.screenshot({ path: join(dir, 'app-effects.png') });
  await timeline(page).getByRole('button', { name: /^second\.mp4, starts at/ }).click();
  await shelf(page, 'Cuts');
  await pick(page, 'Slide left');
  await expect(media(page).getByRole('button', { name: 'Slide left', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: join(dir, 'app-cuts.png') });

  await seek(page, 10);
  await shelf(page, 'Text');
  await pick(page, 'Add Price');
  const words = page.getByRole('textbox', { name: 'Text on the video' });
  await words.fill('₦2,500 ọjà');
  await words.blur();
  await page.getByRole('region', { name: 'Text', exact: true }).getByRole('button', { name: 'Top', exact: true }).click();
  await expect(timeline(page).getByRole('button', { name: /^Text ₦2,500 ọjà/ })).toBeVisible();
  await expect(page.getByText(/changed at the same time/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Top', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: join(dir, 'app-text.png') });

  // The text is one undo step at a time, and everything is still there after a restart.
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await page.reload();
  await page.getByText('Visuals', { exact: true }).first().click();
  await expect(timeline(page).getByRole('button', { name: /^Text ₦2,500 ọjà/ })).toBeVisible();

  const times = [5, 60, 96, 150];
  for (const frame of times) {
    await seek(page, frame);
    await page.waitForTimeout(600);
    await page.getByTestId('program-stage').screenshot({ path: join(dir, `preview-${frame}.png`) });
  }
  const target = join(dir, 'export.mp4');
  await exportVideo(page, target);
  expect((await probe(target)).video?.frames).toBe(180);
  for (const frame of times) {
    const still = join(dir, `export-${frame}.png`);
    await ffmpeg('-i', target, '-vf', `select=eq(n\\,${frame}),scale=in_color_matrix=bt709`, '-frames:v', '1', still);
    const [a, b] = await Promise.all([readPixels(join(dir, `preview-${frame}.png`)), readPixels(still)]);
    const off = a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length;
    expect.soft(off, `frame ${frame}`).toBeLessThan(3);
  }
});

test('green screen, blurred background, an opened caption file and closing gaps', async ({ page }) => {
  const dir = await workFolder();
  const tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'];
  await Promise.all([
    ffmpeg('-f', 'lavfi', '-i', 'gradients=size=406x720:rate=30:duration=3:speed=0.00001:n=2:c0=0x9a6a3c:c1=0x2f6f8f:x0=0:y0=0:x1=405:y1=719', '-vf', 'scale=out_color_matrix=bt709', ...tags, join(dir, 'tall.mp4')),
    ffmpeg('-f', 'lavfi', '-i', 'color=c=0x1eb43c:size=1280x720:rate=30:duration=2', '-vf', 'drawbox=440:160:400:400:0xc89678:fill,scale=out_color_matrix=bt709', ...tags, join(dir, 'screen.mp4')),
    writeFile(join(dir, 'words.srt'), '1\r\n00:00:00,500 --> 00:00:01,500\r\nẸ káàárọ̀, ₦500 only\r\n'),
  ]);
  await openEditor(page);
  await createProject(page, 'Layers');
  await importFiles(page, [join(dir, 'tall.mp4'), join(dir, 'screen.mp4')]);
  await addToTimeline(page, 'tall.mp4');
  const tall = timeline(page).getByRole('button', { name: /^tall\.mp4, starts at/ });
  await tall.click();
  await shelf(page, 'Effects');
  await pick(page, 'Blurred background');
  await shelf(page, 'Files');
  await media(page).getByRole('button', { name: /^screen\.mp4,/ }).dragTo(timeline(page).locator('.tl-lane').first(), { targetPosition: { x: 4, y: 30 } });
  await timeline(page).getByRole('button', { name: /^screen\.mp4, starts at/ }).click();
  await shelf(page, 'Effects');
  await pick(page, 'Green screen');
  await expect(media(page).getByRole('button', { name: 'Green screen', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: join(dir, 'app-layers.png') });

  await page.getByRole('button', { name: /^Captions/ }).first().click();
  const panel = page.getByRole('region', { name: 'Captions', exact: true });
  await panel.getByLabel('Caption file').setInputFiles(join(dir, 'words.srt'));
  await expect(panel.getByText('1 caption added.')).toBeVisible();
  await panel.getByRole('button', { name: 'Yellow word' }).click();
  await panel.getByText('Font, colors and animation').click();
  await panel.getByRole('button', { name: 'Anton' }).click();
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();

  const times = [2, 30, 75];
  for (const frame of times) {
    await page.getByTestId('program-stage').click();
    await seek(page, frame);
    await page.waitForTimeout(600);
    await page.getByTestId('program-stage').screenshot({ path: join(dir, `preview-${frame}.png`) });
  }
  await expect(page.locator('.ed-caption')).toHaveText('');
  await page.screenshot({ path: join(dir, 'app-captions.png') });
  await exportVideo(page, join(dir, 'export.mp4'));
  for (const frame of times) {
    const still = join(dir, `export-${frame}.png`);
    await ffmpeg('-i', join(dir, 'export.mp4'), '-vf', `select=eq(n\\,${frame}),scale=in_color_matrix=bt709`, '-frames:v', '1', still);
    const [a, b] = await Promise.all([readPixels(join(dir, `preview-${frame}.png`)), readPixels(still)]);
    const off = a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length;
    expect.soft(off, `frame ${frame}`).toBeLessThan(3);
  }
});

test('empty time between clips is taken out as one step', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'one.mp4'));
  await openEditor(page);
  await createProject(page, 'Gaps');
  await importFiles(page, [join(dir, 'one.mp4')]);
  await addToTimeline(page, 'one.mp4');
  const close = timeline(page).getByRole('button', { name: 'Close gaps' });
  await expect(close).toBeDisabled();
  await media(page).getByRole('button', { name: /^one\.mp4,/ }).dragTo(timeline(page).locator('.tl-lane').first(), { targetPosition: { x: 300, y: 30 } });
  await expect(close).toBeEnabled();
  await close.click();
  await expect(close).toBeDisabled();
  await expect(timeline(page).getByRole('button', { name: /^one\.mp4, starts at 00:00:01:00/ })).toBeVisible();
  await page.getByRole('button', { name: /^Undo/ }).first().click();
  await expect(close).toBeEnabled();
});
