import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import {
  addToTimeline,
  createProject,
  exportVideo,
  ffmpeg,
  importFiles,
  makeCountedVideo,
  media,
  openEditor,
  probe,
  readBeeps,
  readCounters,
  seek,
  timeline,
  workFolder,
} from './support';

const expectClips = (page: Page, count: number) =>
  expect(timeline(page).getByText(`${count} clip${count === 1 ? '' : 's'}`, { exact: true })).toBeVisible();

test('import, split, trim, delete, undo, reload and export give exactly the frames on the timeline', async ({ page }) => {
  const dir = await workFolder();
  await makeCountedVideo(join(dir, 'counted.mp4'), 6);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await openEditor(page);
  await createProject(page, 'Browser cut');
  await importFiles(page, [join(dir, 'counted.mp4')]);
  await expect(media(page).getByText('counted.mp4')).toBeVisible();
  await addToTimeline(page, 'counted.mp4');
  await expectClips(page, 1);

  // Cut at frame 60 and 90, then drop the second between them.
  await seek(page, 60);
  await page.keyboard.press('s');
  await expectClips(page, 2);
  await seek(page, 90);
  await page.keyboard.press('s');
  await expectClips(page, 3);
  const clip = (index: number) => timeline(page).getByRole('button', { name: /^counted\.mp4, starts at/ }).nth(index);
  await clip(1).click();
  await page.keyboard.press('Delete');
  await expectClips(page, 2);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expectClips(page, 3);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expectClips(page, 2);

  // Trim the end of the last clip to frame 150.
  await clip(1).click();
  await seek(page, 150);
  await page.keyboard.press(']');
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();

  await page.reload();
  await page.getByText('Browser cut', { exact: true }).first().click();
  await expectClips(page, 2);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();

  const target = join(dir, 'export.mp4');
  await exportVideo(page, target);
  expect(await probe(target)).toMatchObject({
    video: { codec: 'h264', width: 1920, height: 1080, rate: '30/1', frames: 150 },
    audio: { codec: 'aac', rate: '48000', channels: 2 },
  });
  expect(await readCounters(target)).toEqual(Array.from({ length: 150 }, (_, frame) => (frame >= 60 && frame < 90 ? 0 : frame)));
  // Beeps at 0, 1, 3 and 4 seconds. The one at 2 seconds was in the part that was cut.
  const beeps = await readBeeps(target);
  expect(beeps).toHaveLength(4);
  for (const [i, time] of [0, 1, 3, 4].entries()) expect(Math.abs(beeps[i]! - time)).toBeLessThan(0.01);

  expect(requests.filter((url) => !url.startsWith(`${new URL(page.url()).origin}/`) && !url.startsWith('blob:'))).toEqual([]);
});

test('a broken file is refused with a reason and the good one beside it still arrives', async ({ page }) => {
  const dir = await workFolder();
  await writeFile(join(dir, 'notes.mp4'), 'this is not a video');
  await ffmpeg('-f', 'lavfi', '-i', 'color=c=0x3060c0:size=1280x720', '-frames:v', '1', join(dir, 'blue.png'));
  await openEditor(page);
  await createProject(page, 'Stills');
  await importFiles(page, [join(dir, 'notes.mp4'), join(dir, 'blue.png')]);
  await expect(page.getByText(/Some files were not imported\. notes\.mp4/)).toBeVisible();
  await expect(media(page).getByText('blue.png')).toBeVisible();
});

test('deleting a project asks first, then removes it for good', async ({ page }) => {
  await openEditor(page);
  await createProject(page, 'Throwaway');
  await page.getByRole('button', { name: 'Back to local projects' }).click();
  await page.getByRole('button', { name: 'Delete Throwaway' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Delete Throwaway' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
  await expect(page.getByRole('button', { name: 'Delete Throwaway' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
  await expect(page.getByText('Throwaway', { exact: true })).toHaveCount(0);
});
