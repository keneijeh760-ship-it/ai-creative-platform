import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, importFiles, makeCountedVideo, openEditor, probe, workFolder } from './support';

test('exports at the chosen size and frame rate, and sound by itself', async ({ page }) => {
  const dir = await workFolder();
  const film = await makeCountedVideo(join(dir, 'film.mp4'), 3);
  await openEditor(page);
  await createProject(page, 'Export choices');
  await importFiles(page, [film]);
  await addToTimeline(page, 'film.mp4');

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Export video' });
  await dialog.getByLabel('Size').selectOption('720');
  await dialog.getByLabel('Frame rate').selectOption('24');
  await dialog.getByLabel('Quality').selectOption('small');
  await expect(dialog.getByText('1280 x 720')).toBeVisible();
  const save = async (button: string, path: string) => {
    await expect(dialog.getByText('Rendering finished')).toBeVisible({ timeout: 150_000 });
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: button }).click();
    const file = await download;
    await file.saveAs(path);
    return file.suggestedFilename();
  };
  await dialog.getByRole('button', { name: 'Start export' }).click();
  await save('Save MP4', join(dir, 'small.mp4'));
  const small = await probe(join(dir, 'small.mp4'));
  expect(small.video).toMatchObject({ codec: 'h264', width: 1280, height: 720, frames: 72 });
  expect(small.duration).toBeCloseTo(3, 1);

  // The choices outlive the window, and a change says that the finished file does not have it.
  await dialog.getByLabel('Export', { exact: true }).selectOption('SOUND');
  await expect(dialog.getByText('These choices are not in the finished file')).toBeVisible();
  await expect(dialog.getByLabel('Size')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Export again' }).click();
  expect(await save('Save M4A', join(dir, 'sound.m4a'))).toBe('Export choices.m4a');
  const sound = await probe(join(dir, 'sound.m4a'));
  expect(sound.video).toBeNull();
  expect(sound.audio).toMatchObject({ codec: 'aac', channels: 2 });
  expect(sound.duration).toBeCloseTo(3, 1);
});

test('keeps the size and frame rate of the project by default', async ({ page }) => {
  const dir = await workFolder();
  const film = await makeCountedVideo(join(dir, 'film.mp4'), 2);
  await openEditor(page);
  await createProject(page, 'Default export');
  await importFiles(page, [film]);
  await addToTimeline(page, 'film.mp4');
  await exportVideo(page, join(dir, 'default.mp4'));
  const { video } = await probe(join(dir, 'default.mp4'));
  expect(video).toMatchObject({ width: 1920, height: 1080, rate: '30/1' });
  // The sound of the file ends a moment after its picture, so the last picture may be held for one frame more.
  expect([60, 61]).toContain(video!.frames);
});
