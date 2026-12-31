import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addCaptions, addToTimeline, createProject, importFiles, makeCountedVideo, openEditor, timeline, workFolder } from './support';

test('captions a project already has can be corrected and saved as an SRT file', async ({ page }) => {
  const dir = await workFolder();
  await openEditor(page);
  await createProject(page, 'Words');
  await importFiles(page, [await makeCountedVideo(join(dir, 'talk.mp4'), 4)]);
  await addToTimeline(page, 'talk.mp4');
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await addCaptions(page, [
    { startSeconds: 0, endSeconds: 1, text: 'Save mobile data' },
    { startSeconds: 1, endSeconds: 2, text: 'evry day' },
    { startSeconds: 3, endSeconds: 4, text: 'Thank you' },
  ]);
  await page.reload();
  await page.getByText('Words', { exact: true }).first().click();

  await page.getByRole('button', { name: 'Captions', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Captions', exact: true });
  await expect(panel.getByRole('heading', { name: '3 captions' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Make captions' })).toHaveCount(0);
  const text = (n: number) => panel.getByRole('textbox', { name: `Text of caption ${n}`, exact: true });

  // Correct a word, and see it in the preview.
  await text(2).fill('every day');
  await text(2).press('Enter');
  await panel.getByRole('button', { name: /^Go to caption 2,/ }).click();
  await expect(page.locator('.ed-caption')).toHaveText('every day');

  // Split and join with the keyboard alone: focus stays in the list.
  await text(1).focus();
  await text(1).press('End');
  for (let i = 0; i < 5; i++) await text(1).press('ArrowLeft');
  await text(1).press('Control+Enter');
  await expect(text(2)).toHaveValue('data');
  await expect(text(2)).toBeFocused();
  await expect(text(1)).toHaveValue('Save mobile');
  const join1 = panel.getByRole('button', { name: 'Join caption 1 with the next' });
  await join1.focus();
  await page.keyboard.press('Enter');
  await expect(text(1)).toHaveValue('Save mobile data');
  await expect(text(1)).toBeFocused();

  // A later start makes the caption before it longer or leaves a gap; an impossible time is explained.
  const times = (n: number) => panel.getByRole('group', { name: `Times of caption ${n}`, exact: true });
  await times(2).getByLabel('Start').fill('0.5');
  await times(2).getByLabel('Start').press('Enter');
  await expect(times(1).getByLabel('End')).toHaveValue('00:00:00:15');
  await times(3).getByLabel('End').fill('9');
  await times(3).getByLabel('End').press('Enter');
  await expect(panel.getByRole('alert')).toHaveText('The clip ends before that.');

  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Save SRT file' }).click();
  expect((await download).suggestedFilename()).toBe('Words.srt');
  await (await download).saveAs(join(dir, 'words.srt'));
  expect(await readFile(join(dir, 'words.srt'), 'utf8')).toBe(
    '1\r\n00:00:00,000 --> 00:00:00,500\r\nSave mobile data\r\n\r\n2\r\n00:00:00,500 --> 00:00:02,000\r\nevery day\r\n\r\n3\r\n00:00:03,000 --> 00:00:04,000\r\nThank you\r\n',
  );

  await panel.getByRole('button', { name: 'Delete caption 3' }).click();
  await expect(panel.getByRole('heading', { name: '2 captions' })).toBeVisible();
  await expect(text(2)).toBeFocused();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(text(3)).toHaveValue('Thank you');
  await panel.getByRole('button', { name: 'Close captions' }).click();
  await expect(page.getByRole('region', { name: 'Inspector', exact: true })).toBeVisible();
});

test('a caption file is opened in the browser, shown on the clip and undone in one step', async ({ page }) => {
  const dir = await workFolder();
  await openEditor(page);
  await createProject(page, 'Opened words');
  await importFiles(page, [await makeCountedVideo(join(dir, 'talk.mp4'), 4)]);
  await addToTimeline(page, 'talk.mp4');
  await page.getByRole('button', { name: 'Captions', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Captions', exact: true });
  await expect(panel.getByRole('button', { name: 'Make captions' })).toHaveCount(0);

  const srt = '1\r\n00:00:00,000 --> 00:00:01,000\r\nẸ káàbọ̀\r\n\r\n2\r\n00:00:01,000 --> 00:00:03,000\r\nOnly ₦500\r\n';
  await writeFile(join(dir, 'words.srt'), srt);
  const chooser = page.waitForEvent('filechooser');
  await panel.getByRole('button', { name: 'Open SRT file' }).click();
  await (await chooser).setFiles(join(dir, 'words.srt'));
  await expect(panel.getByRole('heading', { name: '2 captions' })).toBeVisible();
  await panel.getByRole('button', { name: /^Go to caption 2,/ }).click();
  await expect(page.locator('.ed-caption')).toHaveText('Only ₦500');

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(panel.getByRole('textbox', { name: 'Text of caption 1', exact: true })).toHaveCount(0);
});
