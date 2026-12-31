import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, importFiles, makeCountedVideo, openEditor, timeline, workFolder } from './support';

test('the built-in rules add a filter, text and a sound of the app as one step', async ({ page }) => {
  const dir = await workFolder();
  await openEditor(page);
  await createProject(page, 'Effects by words');
  await importFiles(page, [await makeCountedVideo(join(dir, 'clip.mp4'), 4)]);
  await addToTimeline(page, 'clip.mp4');
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
  const assistant = page.getByRole('region', { name: 'Assistant', exact: true });
  const toggle = page.getByRole('button', { name: 'Assistant panel', exact: true });
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
  await page.getByRole('textbox', { name: 'Ask the assistant to edit' }).fill('Add the Sepia filter and add the title "Buenos días" at the top at 1s and add a crowd laugh at the start');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(assistant.getByText('Crowd laugh', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Apply/ }).first().click();
  await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();
  await expect(timeline(page).getByText('Buenos días')).toBeVisible();
  await assistant.getByRole('button', { name: 'Undo this edit' }).click();
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
  await expect(timeline(page).getByText('Buenos días')).toHaveCount(0);
});
