import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { measureSound, writeCleanSound } from '../../../packages/media-local/src/clean-sound';
import { compileComposition } from '../../../packages/media-local/src/compile-composition';
import { TARGET_LUFS } from '../../../packages/media-local/src/voice';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, openEditor, timeline, workFolder } from './support';

/** Syllables with pauses, on a rumble and some hiss. */
const talk = (level: number) =>
  `aevalsrc='${level}*lt(mod(t,2),1.5)*abs(sin(9*t))*(sin(2*PI*150*t+4*sin(6*t))+0.6*sin(2*PI*300*t+8*sin(6*t))+0.4*sin(2*PI*1200*t+32*sin(6*t)))+0.01*sin(2*PI*40*t)+0.002*(random(0)-0.5)':s=44100:d=6`;
const film = (dir: string, name: string, level: number) =>
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=6', '-f', 'lavfi', '-i', talk(level), ...['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest'], join(dir, name));
test.beforeEach(({ page }) => void page.on('pageerror', (error) => console.warn(`page error: ${error.message}`)));
const lufs = async (file: string, from = 0, seconds = 60) => (await measureSound(file, { from, seconds }))!.lufs!;
const audioTab = async (page: Page, clip: number) => {
  await timeline(page).locator('.timeline-clip').nth(clip).click();
  await page.getByRole('tab', { name: 'Audio', exact: true }).last().click();
};

test('a clearer voice with less noise and an effect is one copy, and both exports of it are as loud at every moment', async ({ page }) => {
  test.setTimeout(400_000);
  const dir = await workFolder();
  await film(dir, 'talk.mp4', 0.04);
  await openEditor(page);
  await createProject(page, 'Clear');
  await importFiles(page, [join(dir, 'talk.mp4')]);
  await addToTimeline(page, 'talk.mp4');
  await audioTab(page, 0);
  const clear = page.getByRole('checkbox', { name: 'Make the voice clearer' });
  const noise = page.getByRole('checkbox', { name: 'Reduce background noise' });
  await clear.check();
  await expect(clear).toBeEnabled({ timeout: 90_000 });
  await noise.check();
  await expect(noise).toBeEnabled({ timeout: 90_000 });
  await expect(clear).toBeChecked();
  await expect(page.getByRole('button', { name: /^talk \(clean clear voice\)\.wav,/ })).toBeVisible();
  const out = join(dir, 'browser.mp4');
  await (await exportVideo(page, out)).getByRole('button', { name: 'Close' }).first().click();
  expect(Math.abs((await lufs(out)) - TARGET_LUFS)).toBeLessThan(0.7);

  const copy = join(dir, 'copy.wav');
  await writeCleanSound(join(dir, 'talk.mp4'), copy, { settings: { noise: true, clear: true } });
  const desktop = join(dir, 'ffmpeg', 'desktop.mp4');
  await compileComposition({
    snapshot: { revision: 1, width: 1920, height: 1080, frameRate: 30, tracks: [{ kind: 'VIDEO', clips: [{ id: 'a', assetId: 'talk', sourceKind: 'VIDEO', startSeconds: 0, durationSeconds: 6, inPointSeconds: 0, audio: { cleanAssetId: 'copy' } }] }] },
    paths: { talk: join(dir, 'talk.mp4'), copy },
    outFile: desktop,
  });
  const levels: [number, number, number][] = [];
  for (let at = 0; at < 6; at += 0.5) levels.push([at, await lufs(out, at, 0.5), await lufs(desktop, at, 0.5)]);
  console.warn(levels.map((level) => level.map((value) => value.toFixed(1)).join(' ')).join(' | '));
  // In a pause only faint noise is left, which each encoder rounds in its own way.
  for (const [at, one, two] of levels) expect(Math.abs(one - two), `at ${at} s`).toBeLessThan(one < -40 ? 2 : 0.6);

  await page.getByRole('group', { name: 'Voice changer' }).getByRole('button', { name: 'Robot' }).click();
  await expect(page.getByRole('button', { name: /^talk \(clean clear robot voice\)\.wav,/ })).toBeVisible({ timeout: 90_000 });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Voice changer' }).getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true');
  await expect(clear).toBeChecked();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(clear).not.toBeChecked();
});

test('a loud and a very quiet clip end up equally loud in one step, and music keeps its volume', async ({ page }) => {
  test.setTimeout(400_000);
  const dir = await workFolder();
  await film(dir, 'loud.mp4', 0.35);
  await film(dir, 'quiet.mp4', 0.02);
  await ffmpeg('-f', 'lavfi', '-i', "aevalsrc='0.05*sin(2*PI*220*t)*(1+0.2*sin(3*t))':s=48000:d=5", join(dir, 'music.wav'));
  await openEditor(page);
  await createProject(page, 'Even');
  await importFiles(page, ['loud.mp4', 'quiet.mp4', 'music.wav'].map((name) => join(dir, name)));
  for (const name of ['loud.mp4', 'quiet.mp4', 'music.wav']) await addToTimeline(page, name);
  await audioTab(page, 0);
  await page.getByRole('button', { name: 'All clips with speech' }).click();
  await expect(page.getByText(/2 clips are at the same normal volume now/)).toBeVisible({ timeout: 120_000 });
  await audioTab(page, 2);
  await expect(page.getByLabel('Volume value in dB')).toHaveValue('0');
  // The music would count along in what is measured.
  await timeline(page).locator('.timeline-clip').nth(2).click();
  await page.keyboard.press('Delete');
  const out = join(dir, 'browser.mp4');
  await exportVideo(page, out);
  const [one, two] = [await lufs(out, 0, 6), await lufs(out, 6, 6)];
  expect(Math.abs(one - TARGET_LUFS)).toBeLessThan(1);
  expect(Math.abs(one - two)).toBeLessThan(0.8);
});
