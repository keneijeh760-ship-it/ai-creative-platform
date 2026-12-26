import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, makeCountedVideo, media, probe, timeline, workFolder } from './support';

/**
 * Edge and Chrome have real open and save dialogs, which a test cannot click. Their two functions are replaced with
 * ones that hand back files from private storage, so everything after the dialog runs as it would for a person.
 */
test('with too little room for a copy, the original file is used in place, and the save dialog gets the finished video', async ({ page }) => {
  const dir = await workFolder();
  const source = await makeCountedVideo(join(dir, 'counted.mp4'), 2);
  await page.route('**/picked.mp4', async (route) => route.fulfill({ body: await readFile(source), contentType: 'video/mp4' }));
  await page.addInitScript(() => {
    const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('outside', { create: true });
    Object.assign(window, {
      showOpenFilePicker: async () => {
        const handle = await (await folder()).getFileHandle('counted.mp4', { create: true });
        const writable = await handle.createWritable();
        await writable.write(await (await fetch('/picked.mp4')).blob());
        await writable.close();
        return [handle];
      },
      showSaveFilePicker: async ({ suggestedName }: { suggestedName: string }) => (await folder()).getFileHandle(suggestedName, { create: true }),
    });
    navigator.storage.estimate = () => Promise.resolve({ quota: 1_000_000, usage: 999_000 });
  });
  await page.goto('/');
  await createProject(page, 'In place');
  await page.getByRole('button', { name: /^Import/ }).first().click();
  await addToTimeline(page, 'counted.mp4');
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
  expect(await page.evaluate(async () => {
    const names: string[] = [];
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('media', { create: true });
    for await (const name of folder.keys()) names.push(name);
    return names;
  })).toEqual([]);

  await page.reload();
  await page.getByText('In place', { exact: true }).first().click();
  await expect(media(page).getByText('counted.mp4')).toBeVisible();
  await expect(media(page).getByText('Missing')).toHaveCount(0);

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Export video' });
  await dialog.getByRole('button', { name: 'Start export' }).click();
  await dialog.getByRole('button', { name: 'Save MP4' }).click();
  await expect(dialog.getByText('Export complete.')).toBeVisible();
  const saved = await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('outside');
    const bytes = new Uint8Array(await (await (await folder.getFileHandle('In place.mp4')).getFile()).arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(text);
  });
  await writeFile(join(dir, 'saved.mp4'), Buffer.from(saved, 'base64'));
  expect((await probe(join(dir, 'saved.mp4'))).duration).toBeCloseTo(2, 1);
});
