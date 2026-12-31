import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { addToTimeline, createProject, ffmpeg, importFiles, makeCountedVideo, openEditor, timeline, workFolder } from './support';

test('beats are marked on music, a clip edge snaps to them, and a sound without a beat says so', async ({ page }) => {
  const dir = await workFolder();
  // A thump every half second from 0.41, which is never on a whole frame.
  await ffmpeg('-f', 'lavfi', '-i', "aevalsrc='if(gt(t,0.41),0.7*exp(-18*mod(t-0.41,0.5))*sin(2*PI*70*mod(t-0.41,0.5)),0)':s=44100:d=8", join(dir, 'music.mp3'));
  await ffmpeg('-f', 'lavfi', '-i', 'anoisesrc=d=6:c=pink:a=0.3:seed=4', join(dir, 'wind.wav'));
  await openEditor(page);
  await createProject(page, 'On the beat');
  await importFiles(page, [await makeCountedVideo(join(dir, 'clip.mp4'), 6), join(dir, 'music.mp3'), join(dir, 'wind.wav')]);
  await addToTimeline(page, 'music.mp3');
  await addToTimeline(page, 'clip.mp4');
  await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();
  const clip = (name: string) => timeline(page).locator('.timeline-clip', { hasText: name });
  // An added clip is selected a moment after it appears.
  await expect(clip('clip.mp4')).toHaveClass(/is-selected/);
  await clip('music.mp3').click();
  const button = timeline(page).getByRole('button', { name: 'Beats', exact: true });
  await button.click();
  const marks = page.locator('.tl-beats path');
  await expect(marks).toHaveCount(1);
  const count = async () => ((await marks.getAttribute('d')) ?? '').split('M').length - 1;
  expect(await count()).toBeGreaterThanOrEqual(14);

  const video = clip('clip.mp4');
  const box = (await video.boundingBox())!;
  const music = (await clip('music.mp3').boundingBox())!;
  const ticks = ((await marks.getAttribute('d')) ?? '').split('M').slice(1).map((part) => music.x + parseFloat(part));
  const wanted = ticks.find((x) => x > box.x + box.width * 0.6)!;
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(wanted + 20, box.y + box.height / 2, { steps: 5 });
  await page.mouse.move(wanted + 3, box.y + box.height / 2, { steps: 5 });
  await expect(page.locator('.tl-guide')).toHaveCount(1);
  await page.mouse.up();
  await expect
    .poll(async () => {
      const now = (await video.boundingBox())!;
      return Math.abs(now.x + now.width - wanted);
    })
    .toBeLessThan(1.6);

  // Remembered in this browser, and gone when switched off.
  await page.reload();
  await page.getByText('On the beat', { exact: true }).first().click();
  await expect(marks).toHaveCount(1);
  await clip('music.mp3').click();
  await button.click();
  await expect(marks).toHaveCount(0);

  await addToTimeline(page, 'wind.wav');
  await clip('wind.wav').click();
  await button.click();
  await expect(page.getByText('No steady beat was found in that sound.')).toBeVisible();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});
