import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { allClips, bridge, createProject, exportTimeline, ffmpeg, launchApp, makeVideo, newUserDataDir, openProject } from './support';

const answerSave = (app: ElectronApplication, target: string) =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog;
  }, target);
const menu = async (page: Page, button: string | RegExp, item: string) => {
  await page.getByRole('button', { name: button }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: item }).or(page.getByRole('menuitemradio', { name: item })).click();
};
async function pixels(path: string, filter = ''): Promise<Buffer> {
  const args = ['-v', 'error', '-i', path, '-vf', `${filter}format=rgb24,scale=320:180:flags=area`, '-frames:v', '1', '-f', 'rawvideo', '-'];
  return (await promisify(execFile)('ffmpeg', args, { encoding: 'buffer', maxBuffer: 1 << 26 })).stdout;
}
const off = (a: Buffer, b: Buffer) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length;

test('copies, versions, pictures, looks and the logo work in the app and after a restart', async () => {
  const userDataDir = await newUserDataDir();
  const film = await makeVideo(join(userDataDir, 'film.mp4'), 3);
  const logo = join(userDataDir, 'shop.png');
  await ffmpeg('-f', 'lavfi', '-i', 'color=c=red:s=400x100', '-frames:v', '1', logo);
  let { app, page } = await launchApp(userDataDir);
  const { projectId, assets } = await createProject(app, page, 'Trip', [film]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id });
  await openProject(page, 'Trip');

  await menu(page, 'Project menu', 'Saved versions');
  await page.getByLabel('Name of this version').fill('First cut');
  await page.getByRole('button', { name: 'Save version' }).click();
  await expect(page.getByRole('button', { name: 'Bring back First cut' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  // The logo, chosen in the app and put in a corner.
  const media = page.getByRole('region', { name: 'Media', exact: true });
  await media.getByRole('button', { name: 'My style' }).click();
  await media.getByLabel('Logo picture').setInputFiles(logo);
  await expect(media.getByRole('img', { name: 'Your logo, shop.png' })).toBeVisible();
  await media.getByRole('button', { name: 'Top left' }).click();
  await expect(page.getByText('Your logo is on the whole video.')).toBeVisible();
  await menu(page, /^Size and frame rate/, '25 frames a second');
  await expect(page.getByText('1920 x 1080, 25 fps')).toBeVisible();

  await page.keyboard.press('Home');
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
  const picture = join(userDataDir, 'cover.png');
  await answerSave(app, picture);
  await menu(page, 'Save this frame as a picture', 'PNG picture');
  await expect(page.getByText('Picture saved.')).toBeVisible({ timeout: 60_000 });
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'project-tools.png') });
  const video = join(userDataDir, 'out.mp4');
  await exportTimeline(app, page, projectId, video);
  const cover = await pixels(picture);
  const at = async (n: number) => off(cover, await pixels(video, `select=eq(n\\,${n}),scale=in_color_matrix=bt709,`));
  expect(await at(20)).toBeLessThan(4);
  expect(await at(20)).toBeLessThan(await at(19));
  expect(await at(20)).toBeLessThan(await at(21));

  await menu(page, 'Project menu', 'Copy this project');
  await expect(page.getByText('Copied as Trip copy.')).toBeVisible();
  await app.close();

  ({ app, page } = await launchApp(userDataDir));
  const copy = (await bridge(page, 'listLocalProjects')).projects.find((project) => project.name === 'Trip copy')!;
  const copied = await bridge(page, 'getLocalProjectContent', copy.projectId);
  expect(allClips(copied)).toHaveLength(2);
  const listed = await bridge(page, 'listLocalMedia', copy.projectId);
  expect(listed.map((asset) => [asset.fileName, asset.bindingStatus]).sort()).toEqual([['film.mp4', 'available'], ['shop.png', 'available']]);
  expect(listed.some((asset) => assets.some((other) => other.id === asset.id))).toBe(false);
  // The files themselves are there once.
  const files = await readdir(userDataDir, { recursive: true });
  expect(files.filter((name) => name.endsWith('.mp4') && !name.includes('renders'))).toHaveLength(2);
  await exportTimeline(app, page, copy.projectId, join(userDataDir, 'copy.mp4'));
  expect(off(await pixels(join(userDataDir, 'copy.mp4')), await pixels(video))).toBeLessThan(1);

  await openProject(page, 'Trip');
  await menu(page, 'Project menu', 'Saved versions');
  await page.getByRole('button', { name: 'Bring back First cut' }).click();
  await expect(page.getByText('1920 x 1080, 30 fps')).toBeVisible();
  expect(allClips(await bridge(page, 'getLocalProjectContent', projectId))).toHaveLength(1);
  const kit = await page.evaluate(() => (window as unknown as { acp: { projectTools: { style(): Promise<{ logo: { fileName: string } }> } } }).acp.projectTools.style());
  expect(kit.logo.fileName).toBe('shop.png');
  expect(JSON.stringify(kit)).not.toContain('\\\\');
  await app.close();
  expect((await readFile(picture)).length).toBeGreaterThan(1000);
});
