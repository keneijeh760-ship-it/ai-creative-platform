import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page, test } from '@playwright/test';
import { bridge, chooseFiles, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject, probe, programMonitor } from './support';

/** The average red, green and blue of a part of one picture. */
async function average(path: string, filter: string): Promise<number[]> {
  const args = ['-v', 'error', '-i', path, '-vf', `${filter},scale=1:1:flags=area,format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', '-'];
  const { stdout } = await promisify(execFile)('ffmpeg', args, { encoding: 'buffer' });
  return [...stdout];
}

const shelf = async (page: Page, name: string, choice: string) => {
  const media = page.getByRole('region', { name: 'Media', exact: true });
  await media.getByRole('group', { name: 'Show' }).getByRole('button', { name, exact: true }).click();
  await media.getByRole('button', { name: choice, exact: true }).click();
};

test('a filter, a transition and text are chosen in the app, undone, kept after a restart and exported', async () => {
  const userDataDir = await newUserDataDir();
  const sources = [join(userDataDir, 'red.mp4'), join(userDataDir, 'blue.mp4')];
  await Promise.all(
    ['0xb03030', '0x3030b0'].map((color, i) =>
      ffmpeg('-f', 'lavfi', '-i', `color=c=${color}:size=1280x720:rate=30:duration=2`, '-f', 'lavfi', '-i', 'sine=frequency=300:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', sources[i]!),
    ),
  );
  let { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: /local project$/i }).first().click();
  await page.getByLabel('Name').fill('Visuals');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('region', { name: 'Media', exact: true })).toBeVisible();
  const projectId = (await bridge(page, 'listLocalProjects')).projects[0]!.projectId;
  await chooseFiles(app, sources);
  const assets = await bridge(page, 'importLocalProjectMedia', projectId);
  for (const name of ['red.mp4', 'blue.mp4']) await bridge(page, 'addLocalClip', projectId, { assetId: assets.find((asset) => asset.fileName === name)!.id });
  await openProject(page, 'Visuals');
  const saved = async () => (await bridge(page, 'getLocalProjectContent', projectId)).composition;
  const clips = async () => (await saved()).tracks.find((track) => track.kind === 'VIDEO' && track.clips.length > 0)!.clips;

  await page.locator('.timeline-clip.is-video').nth(1).click();
  await shelf(page, 'Cuts', 'Wipe right');
  await expect.poll(async () => (await clips())[1]!.effects?.transitionIn).toEqual({ id: 'wipe_right', seconds: 0.5 });
  await shelf(page, 'Filters', 'Silver');
  await expect.poll(async () => (await clips())[1]!.effects?.look?.id).toBe('silver');
  await page.getByRole('button', { name: /^Undo/ }).first().click();
  await expect.poll(async () => (await clips())[1]!.effects).toEqual({ transitionIn: { id: 'wipe_right', seconds: 0.5 } });
  await page.getByRole('button', { name: /^Redo/ }).first().click();
  await expect.poll(async () => (await clips())[1]!.effects?.look?.id).toBe('silver');

  await shelf(page, 'Text', 'Add Price');
  await page.getByRole('textbox', { name: 'Text on the video' }).fill('₦9,000');
  await page.getByRole('region', { name: 'Text', exact: true }).getByRole('button', { name: 'Anton' }).click();
  await expect.poll(async () => (await saved()).titles?.map(({ text, style }) => [text, style?.font])).toEqual([['₦9,000', 'anton']]);
  await expect(programMonitor(page).locator('.ed-caption')).toHaveText('₦9,000');
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'visuals.png') });
  await app.close();

  ({ app, page } = await launchApp(userDataDir));
  await openProject(page, 'Visuals');
  await expect(page.getByRole('button', { name: /^Text ₦9,000/ })).toBeVisible();
  const target = join(userDataDir, 'visuals.mp4');
  await exportTimeline(app, page, projectId, target);
  expect((await probe(target)).duration).toBeCloseTo(4, 1);
  // Before the cut, on both sides of the wipe, and after it: red, then grey from the left.
  const [red, , blue] = await average(target, 'select=eq(n\\,50),crop=iw/8:ih/8:0:0');
  expect(red! - blue!).toBeGreaterThan(80);
  const side = async (x: string) => average(target, `select=eq(n\\,67),crop=iw/8:ih/8:${x}:0`);
  const [left, right] = [await side('0'), await side('iw*7/8')];
  expect(Math.max(...left) - Math.min(...left)).toBeLessThan(12);
  expect(right[0]! - right[2]!).toBeGreaterThan(80);
  await app.close();
});
