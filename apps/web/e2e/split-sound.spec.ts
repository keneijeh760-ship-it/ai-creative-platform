import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { measureSound } from '../../../packages/media-local/src/clean-sound';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, openEditor, timeline, workFolder } from './support';

test('music without a voice stays as music, is nearly gone as voice, and nothing is fetched before it is needed', async ({ page }) => {
  test.setTimeout(400_000);
  const dir = await workFolder();
  const song = fileURLToPath(new URL('../../../packages/media-local/music/new-shoes.mp3', import.meta.url));
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=8', '-ss', '30', '-i', song, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', join(dir, 'song.mp4'));
  const fetched: string[] = [];
  page.on('request', (request) => {
    if (/\.onnx|ort[-.]/.test(request.url())) fetched.push(request.url());
  });
  await openEditor(page);
  await createProject(page, 'Separate');
  await importFiles(page, [join(dir, 'song.mp4')]);
  await addToTimeline(page, 'song.mp4');
  await timeline(page).locator('.timeline-clip').first().click();
  await page.getByRole('tab', { name: 'Audio', exact: true }).last().click();
  expect(fetched).toEqual([]);
  const keep = page.getByRole('group', { name: 'Keep' });
  const levels: Record<string, number> = { Everything: (await measureSound(join(dir, 'song.mp4'), undefined))!.lufs! };
  for (const [part, name] of [['Only music', 'song (music only).wav'], ['Only voice', 'song (voice only).wav']] as const) {
    await keep.getByRole('button', { name: part }).click();
    await expect(page.getByRole('button', { name: new RegExp(`^${name.replace(/[().]/g, '\\$&')},`) })).toBeVisible({ timeout: 150_000 });
    await expect(keep.getByRole('button', { name: part })).toBeEnabled();
    const out = join(dir, `${part}.mp4`);
    await (await exportVideo(page, out)).getByRole('button', { name: 'Close' }).first().click();
    levels[part] = (await measureSound(out, undefined))?.lufs ?? -99;
  }
  console.warn(JSON.stringify(levels));
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'web-split.png') });
  expect(Math.abs(levels['Only music']! - levels.Everything!)).toBeLessThan(1);
  expect(levels['Only voice']).toBeLessThan(levels.Everything! - 12);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(keep.getByRole('button', { name: 'Only music' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(keep.getByRole('button', { name: 'Everything' })).toHaveAttribute('aria-pressed', 'true');
});
