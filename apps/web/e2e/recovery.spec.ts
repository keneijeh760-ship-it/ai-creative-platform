import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, importFiles, makeCountedVideo, media, openEditor, timeline, workFolder } from './support';

test('media the browser has lost is shown as missing and can be found again', async ({ page }) => {
  const dir = await workFolder();
  const source = await makeCountedVideo(join(dir, 'counted.mp4'), 2);
  await openEditor(page);
  await createProject(page, 'Lost media');
  await importFiles(page, [source]);
  await addToTimeline(page, 'counted.mp4');
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    await (await navigator.storage.getDirectory()).removeEntry('media', { recursive: true });
  });
  await page.reload();
  await page.getByText('Lost media', { exact: true }).first().click();
  await expect(media(page).getByText('Missing')).toBeVisible();

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Export video' });
  await dialog.getByRole('button', { name: 'Start export' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Media is offline: counted.mp4');
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Relink counted.mp4' }).click();
  await (await chooser).setFiles(source);
  await expect(media(page).getByText('Missing')).toHaveCount(0);
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
});

test('a full disk stops the import with a plain message', async ({ page }) => {
  const dir = await workFolder();
  await openEditor(page);
  await createProject(page, 'Full');
  await page.evaluate(() => {
    navigator.storage.estimate = () => Promise.resolve({ quota: 1_000_000, usage: 999_999 });
  });
  await importFiles(page, [await makeCountedVideo(join(dir, 'counted.mp4'), 1)]);
  await expect(page.getByText(/no storage space left/)).toBeVisible();
});

test('an export can be cancelled and started again', async ({ page }) => {
  const dir = await workFolder();
  await openEditor(page);
  await createProject(page, 'Cancel');
  await importFiles(page, [await makeCountedVideo(join(dir, 'counted.mp4'), 20)]);
  await addToTimeline(page, 'counted.mp4');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Export video' });
  await dialog.getByRole('button', { name: 'Start export' }).click();
  await expect(dialog.getByRole('progressbar')).toHaveAttribute('aria-valuenow', /^[1-9]/);
  await dialog.getByRole('button', { name: 'Cancel export' }).click();
  await expect(dialog.getByText('Export cancelled.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Export again' }).click();
  await expect(dialog.getByText('Rendering finished')).toBeVisible({ timeout: 120_000 });
});

test('the assistant splits a clip with built-in rules and says it is not AI', async ({ page }) => {
  const dir = await workFolder();
  await openEditor(page);
  await createProject(page, 'Rules');
  await importFiles(page, [await makeCountedVideo(join(dir, 'counted.mp4'), 4)]);
  await addToTimeline(page, 'counted.mp4');
  await expect(page.getByText(/built-in rules, which are not AI/).first()).toBeVisible();
  await page.getByRole('textbox', { name: 'Ask the assistant to edit' }).fill('Split at 1 second');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /^Apply/ }).first().click();
  await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();
});
