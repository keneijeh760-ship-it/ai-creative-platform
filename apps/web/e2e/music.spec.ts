import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { measureSound } from '../../../packages/media-local/src/clean-sound';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, media, openEditor, seek, timeline, workFolder } from './support';

test('music is found by mood and name, fetched only when it is played, and added at the playhead as an ordinary clip', async ({ page }) => {
  test.setTimeout(300_000);
  const dir = await workFolder();
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'plain.mp4'));
  const fetched: string[] = [];
  page.on('request', (request) => {
    if (/\.(music|mp3)(\?|$)/.test(request.url())) fetched.push(request.url());
  });
  await openEditor(page);
  await createProject(page, 'Music');
  await importFiles(page, [join(dir, 'plain.mp4')]);
  await addToTimeline(page, 'plain.mp4');
  await media(page).getByRole('button', { name: 'Music', exact: true }).click();
  const list = media(page).getByRole('list', { name: 'Music' }).getByRole('listitem');
  await expect(list).toHaveCount(20);
  await media(page).getByRole('group', { name: 'Mood' }).getByRole('button', { name: 'Lo-fi' }).click();
  await expect(list).toHaveCount(4);
  await media(page).getByLabel('Search music').fill('blue');
  await expect(list).toHaveCount(1);
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'web-music.png') });
  await media(page).getByLabel('Search music').fill('zzz');
  await expect(media(page).getByText('No music matches that.')).toBeVisible();
  const [licences] = await Promise.all([page.waitForEvent('popup'), media(page).getByRole('link', { name: 'Who made this music' }).click()]);
  await expect(licences.getByText('Autumn, by HoliznaCC0')).toBeVisible();
  await licences.close();
  await media(page).getByLabel('Search music').fill('autumn');
  expect(fetched).toEqual([]);

  const play = media(page).getByRole('button', { name: /^Play Autumn by HoliznaCC0/ });
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => fetched.length).toBe(1);
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'false');

  await timeline(page).locator('.timeline-clip.is-video').click();
  await seek(page, 60);
  await media(page).getByRole('button', { name: 'Add Autumn at the playhead' }).click();
  const clip = timeline(page).locator('.timeline-clip.is-audio');
  await expect(clip).toHaveCount(1, { timeout: 60_000 });
  // From second 2 to the end of the video.
  const [video, music] = [(await timeline(page).locator('.timeline-clip.is-video').boundingBox())!, (await clip.boundingBox())!];
  expect(Math.abs(music.x - video.x - video.width / 3)).toBeLessThan(3);
  expect(Math.abs(music.x + music.width - video.x - video.width)).toBeLessThan(3);

  await clip.click();
  await page.getByRole('tab', { name: 'Audio', exact: true }).last().click();
  await expect(page.getByRole('checkbox', { name: 'Lower while someone speaks' })).toBeEnabled();
  await page.getByLabel('Volume value in dB').fill('-6');
  await page.getByLabel('Volume value in dB').press('Enter');
  await timeline(page).getByRole('button', { name: 'Beats', exact: true }).click();
  await expect(page.locator('.tl-beats path')).toHaveCount(1, { timeout: 60_000 });
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();

  const out = join(dir, 'out.mp4');
  await exportVideo(page, out);
  const [before, after] = [await measureSound(out, { from: 0, seconds: 1.8 }), await measureSound(out, { from: 2.5, seconds: 3 })];
  expect(before?.peakDb ?? -99).toBeLessThan(-60);
  expect(after!.peakDb).toBeGreaterThan(-40);
});
