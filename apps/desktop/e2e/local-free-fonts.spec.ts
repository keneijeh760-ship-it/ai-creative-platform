import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { bridge, chooseFiles, ffmpeg, launchApp, newUserDataDir, openProject } from './support';

/** Needs the internet: the fonts come from Fontsource. */
test('a free font is found by name, drawn in its own letters, and used in a title', async () => {
  test.setTimeout(180_000);
  const userDataDir = await newUserDataDir();
  const source = join(userDataDir, 'plain.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source);
  const { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: /local project$/i }).first().click();
  await page.getByLabel('Name').fill('Fonts');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('region', { name: 'Media' })).toBeVisible();
  const projectId = (await bridge(page, 'listLocalProjects')).projects[0]!.projectId;
  await chooseFiles(app, [source]);
  const [asset] = await bridge(page, 'importLocalProjectMedia', projectId);
  await bridge(page, 'addLocalClip', projectId, { assetId: asset!.id });
  await openProject(page, 'Fonts');
  const media = page.getByRole('region', { name: 'Media' });
  await media.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Text' }).click();
  await media.getByRole('button', { name: 'Add Price' }).click();
  await page.getByRole('button', { name: 'Find more free fonts' }).click();
  const fonts = page.getByRole('region', { name: 'Free fonts' });
  await fonts.getByRole('searchbox', { name: 'Find a font' }).fill('Italiana');
  const row = fonts.getByRole('button', { name: 'Italiana', exact: true });
  await expect.poll(() => page.evaluate(() => [...document.fonts].some((face) => /free italiana 400/.test(face.family) && face.status === 'loaded'))).toBe(true);
  await row.click();
  await expect(page.getByRole('region', { name: 'Text', exact: true }).getByRole('button', { name: /^Italiana/, pressed: true })).toBeVisible();
  await expect.poll(async () => JSON.stringify((await bridge(page, 'getLocalProjectContent', projectId)).composition)).toMatch(/"font":"(?!anton)[^"]+"/);
  await fonts.screenshot({ path: test.info().outputPath('fonts.png') });
  await app.close();
});
