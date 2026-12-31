import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import { allClips, bridge, createProject, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject } from './support';

async function brightness(path: string): Promise<number> {
  const args = ['-v', 'error', '-ss', '1', '-i', path, '-vf', 'format=gray,scale=64:36:flags=area', '-frames:v', '1', '-f', 'rawvideo', '-'];
  const { stdout } = await promisify(execFile)('ffmpeg', args, { encoding: 'buffer' });
  return stdout.reduce((sum, value) => sum + value, 0) / stdout.length;
}

test('a corrected clip and its curve are undone step by step, kept after a restart, and exported', async () => {
  const userDataDir = await newUserDataDir();
  const dark = join(userDataDir, 'dark.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'gradients=size=640x360:rate=30:duration=2:speed=0.00001:n=2:c0=0x080604:c1=0x70603c:x0=0:y0=0:x1=639:y1=359', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', dark);
  let { app, page } = await launchApp(userDataDir);
  const { projectId, assets } = await createProject(app, page, 'Dark', [dark]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id });
  await openProject(page, 'Dark');
  await exportTimeline(app, page, projectId, join(userDataDir, 'before.mp4'));
  const look = async () => allClips(await bridge(page, 'getLocalProjectContent', projectId))[0]!.effects?.look ?? null;

  await page.getByRole('region', { name: 'Timeline' }).getByRole('button', { name: /^dark\.mp4, starts at/ }).click();
  await expect(async () => {
    await page.getByRole('button', { name: 'Correct automatically' }).click();
    await expect(page.getByText('Corrected. Fine-tune it below.')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect.poll(look).not.toBeNull();
  const corrected = await look();
  const level = page.getByRole('textbox', { name: 'Level value in percent', exact: true });
  await level.fill('70');
  await level.press('Enter');
  await level.blur();
  await expect.poll(async () => (await look())?.curves).toEqual({ all: [0, 0.25, 0.7, 0.75, 1] });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(look).toEqual(corrected);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(async () => (await look())?.curves?.all?.[2]).toBe(0.7);
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'color-fix.png') });
  const kept = await look();
  await app.close();

  ({ app, page } = await launchApp(userDataDir));
  expect(await look()).toEqual(kept);
  await exportTimeline(app, page, projectId, join(userDataDir, 'after.mp4'));
  await app.close();
  expect(await brightness(join(userDataDir, 'after.mp4'))).toBeGreaterThan((await brightness(join(userDataDir, 'before.mp4'))) + 15);
});
